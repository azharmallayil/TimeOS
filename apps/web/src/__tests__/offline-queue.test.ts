import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearOfflineQueue,
  enqueueOfflinePunch,
  flushOfflineQueue,
  listOfflineQueue,
  pendingCount,
  retryFailedPunch,
  type OfflinePunchEvent,
} from '../lib/offline-queue';

function installInMemoryIndexedDbMock() {
  const stores = new Map<string, Map<string, OfflinePunchEvent>>();

  const indexedDbStub = {
    open: (dbName: string) => {
      if (!stores.has(dbName)) {
        stores.set(dbName, new Map());
      }
      const map = stores.get(dbName)!;

      const req: {
        result?: unknown;
        error?: Error | null;
        onsuccess: ((ev: Event) => void) | null;
        onerror: ((ev: Event) => void) | null;
        onupgradeneeded: ((ev: Event) => void) | null;
      } = {
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
      };

      const db = {
        objectStoreNames: { contains: () => true },
        createObjectStore: () => ({ createIndex: () => undefined }),
        close: () => undefined,
        transaction: () => {
          let pendingOps = 0;
          let completed = false;
          const tx: {
            oncomplete: ((ev: Event) => void) | null;
            onerror: ((ev: Event) => void) | null;
            onabort: ((ev: Event) => void) | null;
            objectStore: () => unknown;
          } = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore: () => {
              const track = <T>(executor: () => T) => {
                pendingOps += 1;
                const req: {
                  result?: T;
                  error?: Error | null;
                  onsuccess: ((ev: Event) => void) | null;
                  onerror: ((ev: Event) => void) | null;
                } = {
                  onsuccess: null,
                  onerror: null,
                };
                queueMicrotask(() => {
                  try {
                    req.result = executor();
                    req.onsuccess?.(new Event('success'));
                  } catch (err) {
                    req.error = err as Error;
                    req.onerror?.(new Event('error'));
                  } finally {
                    pendingOps -= 1;
                    if (pendingOps === 0 && !completed) {
                      completed = true;
                      queueMicrotask(() => tx.oncomplete?.(new Event('complete')));
                    }
                  }
                });
                return req;
              };

              return {
                add: (val: OfflinePunchEvent) =>
                  track(() => {
                    if (map.has(val.clientEventId)) {
                      throw new Error('Duplicate clientEventId in IndexedDB');
                    }
                    map.set(val.clientEventId, structuredClone(val));
                    return val.clientEventId;
                  }),
                put: (val: OfflinePunchEvent) =>
                  track(() => {
                    map.set(val.clientEventId, structuredClone(val));
                    return val.clientEventId;
                  }),
                get: (key: string) => track(() => structuredClone(map.get(key))),
                getAll: () => track(() => Array.from(map.values(), (v) => structuredClone(v))),
                delete: (key: string) =>
                  track(() => {
                    map.delete(key);
                    return undefined;
                  }),
                clear: () =>
                  track(() => {
                    map.clear();
                    return undefined;
                  }),
              };
            },
          };

          return tx;
        },
      };

      req.result = db;
      queueMicrotask(() => {
        req.onupgradeneeded?.(new Event('upgradeneeded'));
        req.onsuccess?.(new Event('success'));
      });

      return req;
    },
  };

  vi.stubGlobal('indexedDB', indexedDbStub);
}

describe('Phase 6 IndexedDB Offline Punch Queue', () => {
  beforeEach(() => {
    installInMemoryIndexedDbMock();
  });

  afterEach(async () => {
    await clearOfflineQueue();
    vi.unstubAllGlobals();
  });

  it('queues punches with client-generated UUIDs, keeps occurredAtUtc immutable, and clears after sync', async () => {
    const capturedAt1 = '2026-11-25T05:45:00.000Z';
    const capturedAt2 = '2026-11-25T14:05:00.000Z';

    const ev1 = await enqueueOfflinePunch({
      punchType: 'clock_in',
      occurredAtUtc: capturedAt1,
      latitude: 24.7136,
      longitude: 46.6753,
      gpsAccuracyMeters: 14,
    });
    const ev2 = await enqueueOfflinePunch({
      punchType: 'clock_out',
      occurredAtUtc: capturedAt2,
      latitude: null,
      longitude: null,
      gpsAccuracyMeters: null,
    });

    expect(ev1.clientEventId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(ev1.clientEventId).not.toBe(ev2.clientEventId);
    expect(ev1.syncedAtUtc).toBeNull();
    expect(await pendingCount()).toBe(2);

    let capturedPayloads: Array<{
      clientEventId: string;
      occurredAtUtc: string;
      syncedAtUtc?: string | null;
      isOfflineQueued: boolean;
    }> = [];

    const summary = await flushOfflineQueue(async (events) => {
      capturedPayloads = events;
      return {
        processed: events.length,
        accepted: 1,
        duplicatesIgnored: 1,
        rejected: 0,
        results: [
          {
            clientEventId: ev1.clientEventId,
            status: 'accepted',
            event: null,
            message: 'Accepted',
          },
          {
            clientEventId: ev2.clientEventId,
            status: 'duplicate_ignored',
            event: null,
            message: 'Duplicate ignored',
          },
        ],
      };
    });

    expect(summary).toEqual({ synced: 1, duplicatesIgnored: 1, rejected: 0 });
    expect(capturedPayloads[0]?.occurredAtUtc).toBe(capturedAt1);
    expect(capturedPayloads[1]?.occurredAtUtc).toBe(capturedAt2);
    expect(typeof capturedPayloads[0]?.syncedAtUtc).toBe('string');
    expect(capturedPayloads[0]?.syncedAtUtc).not.toBe(capturedAt1);
    expect(capturedPayloads[0]?.isOfflineQueued).toBe(true);
    expect(await pendingCount()).toBe(0);
  });

  it('retains failed punches with original clientEventId & timestamp and allows safe retry', async () => {
    const capturedAt = '2026-11-25T06:00:00.000Z';
    const ev = await enqueueOfflinePunch({
      punchType: 'clock_in',
      occurredAtUtc: capturedAt,
      latitude: 24.8,
      longitude: 46.8,
      gpsAccuracyMeters: 20,
    });

    const failedSummary = await flushOfflineQueue(async () => ({
      processed: 1,
      accepted: 0,
      duplicatesIgnored: 0,
      rejected: 1,
      results: [
        {
          clientEventId: ev.clientEventId,
          status: 'rejected',
          event: null,
          message: 'Strict geofence boundary exceeded',
        },
      ],
    }));

    expect(failedSummary.rejected).toBe(1);
    const itemsAfterFail = await listOfflineQueue();
    expect(itemsAfterFail).toHaveLength(1);
    expect(itemsAfterFail[0]?._status).toBe('failed');
    expect(itemsAfterFail[0]?.occurredAtUtc).toBe(capturedAt);
    expect(itemsAfterFail[0]?.clientEventId).toBe(ev.clientEventId);

    await retryFailedPunch(ev.clientEventId);
    const itemsAfterRetry = await listOfflineQueue();
    expect(itemsAfterRetry[0]?._status).toBe('queued');
    expect(itemsAfterRetry[0]?.occurredAtUtc).toBe(capturedAt);
  });
});

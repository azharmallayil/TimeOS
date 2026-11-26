/**
 * IndexedDB-backed offline attendance event queue with background sync support.
 *
 * Uses the `offline-punches` object store to persist mobile attendance events
 * created while offline. Key invariants enforced by design:
 *  1. Client-generated UUIDv4 (`clientEventId`) ensures idempotent deduplication.
 *  2. Original capture timestamp (`occurredAtUtc`) is stored separately from
 *     synchronization timestamp (`syncedAtUtc`) and is never mutated once queued.
 *  3. Any timestamp correction after queueing must go through the auditable HR
 *     Attendance Adjustment workflow rather than editing local offline records.
 */

import type { MobilePunchSyncBatchResult, MobilePunchType } from '@timeos/shared';
import type { SubmitMobilePunchInput } from '@timeos/validation';

export interface OfflinePunchEvent {
  /** Client-generated UUID for idempotent dedup on server */
  clientEventId: string;
  punchType: MobilePunchType;
  /** Immutable client capture timestamp (ISO 8601 UTC) */
  occurredAtUtc: string;
  /** Sync attempt timestamp populated when transmitted to server */
  syncedAtUtc: string | null;
  isOfflineQueued: true;
  latitude: number | null;
  longitude: number | null;
  gpsAccuracyMeters: number | null;
  locationId?: string | null;
  mobileDeviceId?: string | null;
  mobileSessionId?: string | null;
  photoDataUrl?: string | null;
  _status: 'queued' | 'syncing' | 'failed';
  _failReason?: string;
  _createdAt: number;
}

const DB_NAME = 'timeos-mobile';
const DB_VERSION = 1;
const STORE_NAME = 'offline-punches';
const SYNC_TAG = 'timeos-offline-punch-sync';

export function generateClientEventId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB is not available in this environment'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'clientEventId' });
        store.createIndex('by_status', '_status', { unique: false });
        store.createIndex('by_created', '_createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function waitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function requestBackgroundSync(): void {
  if (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'SyncManager' in window
  ) {
    navigator.serviceWorker.ready
      .then((reg) => {
        const syncReg = reg as unknown as { sync?: { register(tag: string): Promise<void> } };
        return syncReg.sync?.register(SYNC_TAG);
      })
      .catch(() => {
        // Background sync unavailable or permission deferred; online listener handles flush
      });
  }
}

export async function enqueueOfflinePunch(
  punch: Omit<
    OfflinePunchEvent,
    'clientEventId' | 'isOfflineQueued' | 'syncedAtUtc' | '_status' | '_createdAt'
  >,
): Promise<OfflinePunchEvent> {
  const db = await openDb();
  const event: OfflinePunchEvent = {
    ...punch,
    clientEventId: generateClientEventId(),
    isOfflineQueued: true,
    syncedAtUtc: null,
    _status: 'queued',
    _createdAt: Date.now(),
  };

  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const txDone = waitTransaction(tx);
    tx.objectStore(STORE_NAME).add(event);
    await txDone;
    requestBackgroundSync();
    return event;
  } finally {
    db.close();
  }
}

export async function listOfflineQueue(): Promise<OfflinePunchEvent[]> {
  if (!isIndexedDbAvailable()) return [];
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const txDone = waitTransaction(tx);
    const store = tx.objectStore(STORE_NAME);
    const items = await new Promise<OfflinePunchEvent[]>((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as OfflinePunchEvent[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read offline queue'));
    });
    await txDone;
    return items.sort((a, b) => a._createdAt - b._createdAt);
  } finally {
    db.close();
  }
}

export async function listQueuedPunches(): Promise<OfflinePunchEvent[]> {
  const all = await listOfflineQueue();
  return all.filter((ev) => ev._status === 'queued');
}

export async function pendingCount(): Promise<number> {
  const all = await listOfflineQueue();
  return all.filter((ev) => ev._status === 'queued' || ev._status === 'syncing').length;
}

export async function retryFailedPunch(clientEventId: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const txDone = waitTransaction(tx);
    const store = tx.objectStore(STORE_NAME);
    await new Promise<void>((resolve, reject) => {
      const req = store.get(clientEventId);
      req.onsuccess = () => {
        const existing = req.result as OfflinePunchEvent | undefined;
        if (existing && existing._status === 'failed') {
          // Never modify occurredAtUtc or clientEventId on retry; enqueue put synchronously inside same IDB tx
          const putReq = store.put({
            ...existing,
            _status: 'queued',
            _failReason: undefined,
          });
          putReq.onsuccess = () => resolve();
          putReq.onerror = () => reject(putReq.error ?? new Error('Failed to update queued punch'));
        } else {
          resolve();
        }
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to read queued punch'));
    });
    await txDone;
    requestBackgroundSync();
  } finally {
    db.close();
  }
}

export function toSyncPunchPayload(
  event: OfflinePunchEvent,
  syncedAtIso = new Date().toISOString(),
): SubmitMobilePunchInput {
  return {
    clientEventId: event.clientEventId,
    punchType: event.punchType,
    occurredAtUtc: event.occurredAtUtc,
    syncedAtUtc: syncedAtIso,
    isOfflineQueued: true,
    latitude: event.latitude,
    longitude: event.longitude,
    gpsAccuracyMeters: event.gpsAccuracyMeters,
    locationId: event.locationId ?? null,
    mobileDeviceId: event.mobileDeviceId ?? null,
    mobileSessionId: event.mobileSessionId ?? null,
    photoDataUrl: event.photoDataUrl ?? null,
  };
}

export async function flushOfflineQueue(
  syncFn: (events: SubmitMobilePunchInput[]) => Promise<MobilePunchSyncBatchResult>,
): Promise<{ synced: number; duplicatesIgnored: number; rejected: number }> {
  const queued = await listQueuedPunches();
  if (queued.length === 0) {
    return { synced: 0, duplicatesIgnored: 0, rejected: 0 };
  }

  const db = await openDb();
  try {
    const lockTx = db.transaction(STORE_NAME, 'readwrite');
    const lockDone = waitTransaction(lockTx);
    const lockStore = lockTx.objectStore(STORE_NAME);
    for (const ev of queued) {
      lockStore.put({ ...ev, _status: 'syncing' });
    }
    await lockDone;
  } finally {
    db.close();
  }

  const syncTimestampIso = new Date().toISOString();
  const payload = queued.map((ev) => toSyncPunchPayload(ev, syncTimestampIso));

  try {
    const response = await syncFn(payload);
    const dbDone = await openDb();
    try {
      const doneTx = dbDone.transaction(STORE_NAME, 'readwrite');
      const txDone = waitTransaction(doneTx);
      const doneStore = doneTx.objectStore(STORE_NAME);
      const resultMap = new Map(response.results.map((r) => [r.clientEventId, r]));

      for (const ev of queued) {
        const res = resultMap.get(ev.clientEventId);
        if (!res) {
          doneStore.put({ ...ev, _status: 'queued' });
        } else if (res.status === 'accepted' || res.status === 'duplicate_ignored') {
          doneStore.delete(ev.clientEventId);
        } else {
          doneStore.put({
            ...ev,
            syncedAtUtc: syncTimestampIso,
            _status: 'failed',
            _failReason: res.message,
          });
        }
      }
      await txDone;
    } finally {
      dbDone.close();
    }

    return {
      synced: response.accepted,
      duplicatesIgnored: response.duplicatesIgnored,
      rejected: response.rejected,
    };
  } catch (err) {
    const dbRevert = await openDb();
    try {
      const revertTx = dbRevert.transaction(STORE_NAME, 'readwrite');
      const revertDone = waitTransaction(revertTx);
      const revertStore = revertTx.objectStore(STORE_NAME);
      for (const ev of queued) {
        revertStore.put({ ...ev, _status: 'queued' });
      }
      await revertDone;
    } finally {
      dbRevert.close();
    }
    throw err;
  }
}

export async function clearOfflineQueue(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const txDone = waitTransaction(tx);
    tx.objectStore(STORE_NAME).clear();
    await txDone;
  } finally {
    db.close();
  }
}

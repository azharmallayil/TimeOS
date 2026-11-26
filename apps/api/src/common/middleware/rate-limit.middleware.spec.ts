import type { NextFunction, Request, Response } from 'express';
import { createApiRateLimitMiddleware } from './rate-limit.middleware';

function mockReq(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    ip: '203.0.113.10',
    originalUrl: '/api/v1/attendance/events',
    url: '/api/v1/attendance/events',
    ...overrides,
  } as Request;
}

function mockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = null;

  const res = {
    setHeader: jest.fn((key: string, value: string) => {
      headers[key] = value;
    }),
    status: jest.fn((code: number) => {
      statusCode = code;
      return res;
    }),
    json: jest.fn((payload: unknown) => {
      body = payload;
      return res;
    }),
  } as unknown as Response;

  return {
    res,
    headers,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

describe('createApiRateLimitMiddleware', () => {
  it('allows requests below threshold and emits rate limit headers', () => {
    const middleware = createApiRateLimitMiddleware({ maxRequests: 2, windowMs: 60_000 });
    const next: NextFunction = jest.fn();

    const first = mockRes();
    middleware(mockReq(), first.res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(first.headers['X-RateLimit-Limit']).toBe('2');
    expect(first.headers['X-RateLimit-Remaining']).toBe('1');

    const second = mockRes();
    middleware(mockReq(), second.res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(second.headers['X-RateLimit-Remaining']).toBe('0');

    const third = mockRes();
    middleware(mockReq(), third.res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(third.getStatus()).toBe(429);
    expect(third.headers['Retry-After']).toBeDefined();
    expect(third.getBody()).toEqual(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({ code: 'RATE_LIMIT_EXCEEDED' }),
      }),
    );
  });

  it('bypasses health endpoint checks', () => {
    const middleware = createApiRateLimitMiddleware({ maxRequests: 1, windowMs: 60_000 });
    const next: NextFunction = jest.fn();

    middleware(mockReq({ originalUrl: '/api/v1/health' }), mockRes().res, next);
    middleware(mockReq({ originalUrl: '/api/v1/health' }), mockRes().res, next);
    expect(next).toHaveBeenCalledTimes(2);
  });
});

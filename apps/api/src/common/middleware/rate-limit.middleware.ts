import type { NextFunction, Request, Response } from 'express';
import { SlidingWindowRateLimiter } from '@timeos/shared';

export interface ApiRateLimitOptions {
  maxRequests?: number;
  windowMs?: number;
}

/**
 * Extracts caller key for API throttling, isolating API-key clients from shared NAT IPs.
 */
function resolveRateLimitKey(req: Request): string {
  const apiKeyHeader = req.headers['x-api-key'];
  if (typeof apiKeyHeader === 'string' && apiKeyHeader.trim().length > 0) {
    return `apikey:${apiKeyHeader.trim().slice(0, 20)}`;
  }

  const forwardedFor = req.headers['x-forwarded-for'];
  const firstForwarded =
    typeof forwardedFor === 'string'
      ? forwardedFor.split(',')[0]?.trim()
      : Array.isArray(forwardedFor)
        ? forwardedFor[0]?.trim()
        : undefined;

  return `ip:${firstForwarded || req.ip || req.socket?.remoteAddress || 'unknown'}`;
}

export function createApiRateLimitMiddleware(options: ApiRateLimitOptions = {}) {
  const maxRequests =
    options.maxRequests && options.maxRequests > 0 ? options.maxRequests : 240;
  const windowMs = options.windowMs && options.windowMs >= 1000 ? options.windowMs : 60_000;
  const limiter = new SlidingWindowRateLimiter(maxRequests, windowMs);

  return (req: Request, res: Response, next: NextFunction): void => {
    const path = req.originalUrl || req.url || '';
    if (path.startsWith('/api/v1/health')) {
      next();
      return;
    }

    const result = limiter.check(resolveRateLimitKey(req));
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));

    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please slow down and retry shortly.',
          retryAfterSeconds: result.retryAfterSeconds,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    next();
  };
}

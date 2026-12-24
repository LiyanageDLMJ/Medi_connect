import { NextFunction, Request, Response } from 'express';
import { HOUR, MINUTE, MemoryStore, ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { AuthenticatedRequest } from './requireAuth';

// C-05 Rate limiting and resource quotas (MC-TSP-05 statements 1 and 3).
// Counters live in process memory inside TB1 so floods add no MongoDB load.
// No route exposes or modifies these counters (TM-05-06).
export const AUTH_WINDOW_MS = 15 * MINUTE;
export const AUTH_MAX_REQUESTS = 10;

export const API_WINDOW_MS = 15 * MINUTE;
export const API_MAX_REQUESTS = 100;

export const UPLOAD_WINDOW_MS = HOUR;
export const UPLOAD_MAX_REQUESTS = 30;

export const SOCKET_MESSAGE_WINDOW_MS = 15 * MINUTE;
export const SOCKET_MESSAGE_MAX_MESSAGES = 100;

// Identical replies regardless of account existence or role (TM-05-08, TM-05-09).
export const TOO_MANY_AUTH_REQUESTS = 'Too many attempts. Please try again later.';
export const TOO_MANY_REQUESTS = 'Too many requests. Please try again later.';
export const TOO_MANY_UPLOADS = 'Too many uploads. Please try again later.';
export const TOO_MANY_MESSAGES = 'Too many messages. Please try again later.';

const clientIpKey = (req: Request): string => ipKeyGenerator(req.ip || 'unknown');

const userOrIpKey = (req: Request): string => {
  const userId = (req as AuthenticatedRequest).user?.id;
  return userId ? `user:${userId}` : clientIpKey(req);
};

const authStore = new MemoryStore();
const apiStore = new MemoryStore();
const uploadStore = new MemoryStore();

const commonOptions = {
  standardHeaders: 'draft-7' as const,
  legacyHeaders: false,
};

// Public authentication endpoints: 10 attempts / 15 minutes per client address (TM-05-01).
export const authLimiter = rateLimit({
  ...commonOptions,
  store: authStore,
  windowMs: AUTH_WINDOW_MS,
  limit: AUTH_MAX_REQUESTS,
  keyGenerator: clientIpKey,
  message: { message: TOO_MANY_AUTH_REQUESTS },
});

// Authenticated API and REST messaging routes: 100 requests / 15 minutes per user (TM-05-04).
export const apiLimiter = rateLimit({
  ...commonOptions,
  store: apiStore,
  windowMs: API_WINDOW_MS,
  limit: API_MAX_REQUESTS,
  keyGenerator: userOrIpKey,
  message: { message: TOO_MANY_REQUESTS },
});

// Upload endpoints: 30 uploads / hour per user (TM-05-03).
export const uploadLimiter = rateLimit({
  ...commonOptions,
  store: uploadStore,
  windowMs: UPLOAD_WINDOW_MS,
  limit: UPLOAD_MAX_REQUESTS,
  keyGenerator: userOrIpKey,
  message: { message: TOO_MANY_UPLOADS },
});

// Variant for PUT /profile: shares the same 30/hour bucket, counted only on multipart uploads.
export const profileUploadLimiter = (req: Request, res: Response, next: NextFunction) => {
  if (req.is('multipart/form-data')) {
    uploadLimiter(req, res, next);
    return;
  }
  next();
};

// Socket.IO is not HTTP, so send_message tracks its own per-user fixed window in memory (TM-05-04).
interface CounterWindow {
  count: number;
  resetAt: number;
}

const socketCounters = new Map<string, CounterWindow>();

const pruneExpiredSocketCounters = (now: number) => {
  for (const [key, entry] of socketCounters) {
    if (entry.resetAt <= now) socketCounters.delete(key);
  }
};

export const allowSocketMessage = (userId: string, now = Date.now()): boolean => {
  if (socketCounters.size > 1000) pruneExpiredSocketCounters(now);

  const existing = socketCounters.get(userId);
  if (!existing || existing.resetAt <= now) {
    socketCounters.set(userId, { count: 1, resetAt: now + SOCKET_MESSAGE_WINDOW_MS });
    return true;
  }
  if (existing.count >= SOCKET_MESSAGE_MAX_MESSAGES) return false;

  existing.count += 1;
  return true;
};

// For automated tests only; never wired to any route or socket event (TM-05-06).
export const resetRateLimiters = async (): Promise<void> => {
  await Promise.all([authStore.resetAll(), apiStore.resetAll(), uploadStore.resetAll()]);
  socketCounters.clear();
};

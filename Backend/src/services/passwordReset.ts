import crypto from 'crypto';
import { Request } from 'express';
import mongoose from 'mongoose';
import AuditLog from '../models/AuditLog';
import User from '../models/UserModel';
import { auditRequest, buildAuditEvent } from '../utils/auditLog';

export const RESET_LINK_LIFETIME_MINUTES = 30;
// C-05 / MC-TSP-05 statement 2: waiting period between password reset emails per account.
export const RESET_COOLDOWN_MS = 2 * 60 * 1000;

const TOKEN_BYTES = 32;
const TOKEN_FORMAT = /^[0-9a-f]{64}$/;

// The token is 256 random bits, so a fast hash is enough.
const hashResetToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

// Also keeps query operators such as {"$ne": ""} out of the database query.
export const isResetTokenFormat = (token: unknown): token is string =>
  typeof token === 'string' && TOKEN_FORMAT.test(token);

export const createResetToken = async (userId: unknown, req?: Request): Promise<string | null> => {
  const token = crypto.randomBytes(TOKEN_BYTES).toString('hex');
  const now = new Date();
  const session = await mongoose.startSession();
  let created = false;
  try {
    await session.withTransaction(async () => {
      created = false;
      const result = await User.updateOne(
        {
          _id: userId,
          $or: [
            { resetPasswordLastSentAt: null },
            { resetPasswordLastSentAt: { $lte: new Date(now.getTime() - RESET_COOLDOWN_MS) } },
          ],
        },
        {
          $set: {
            resetPasswordToken: hashResetToken(token),
            resetPasswordExpires: new Date(now.getTime() + RESET_LINK_LIFETIME_MINUTES * 60 * 1000),
            resetPasswordLastSentAt: now,
          },
        },
        { session },
      );
      if (result.matchedCount !== 1) return;

      const event = req
        ? buildAuditEvent(req, {
            action: 'password_reset_request',
            result: 'success',
            targetId: String(userId),
          })
        : {
            actorId: 'system',
            actorRole: 'system',
            action: 'password_reset_request',
            targetId: String(userId),
            result: 'success' as const,
            ipAddress: 'unknown',
          };
      await AuditLog.create([{ ...event, createdAt: new Date() }], { session });
      created = true;
    });
  } finally {
    await session.endSession();
  }
  if (!created) {
    if (req) {
      await auditRequest(req, { action: 'password_reset_request', result: 'denied', targetId: null });
    }
    return null;
  }
  return token;
};

// One atomic update, so a link cannot be used twice, even at the same moment.
export const redeemResetToken = async (token: string, newPasswordHash: string, req: Request): Promise<boolean> => {
  const session = await mongoose.startSession();
  let reset = false;
  try {
    await session.withTransaction(async () => {
      const filter = { resetPasswordToken: hashResetToken(token), resetPasswordExpires: { $gt: new Date() } };
      const candidate = await User.findOne(filter).select('_id userType').session(session);
      if (!candidate) return;

      const user = await User.findOneAndUpdate(
        filter,
        { $set: { password: newPasswordHash }, $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 } },
        { new: true, session },
      );
      if (!user) return;

      const event = {
        ...buildAuditEvent(req, {
          action: 'password_reset',
          result: 'success' as const,
          targetId: String(user._id),
        }),
        actorId: String(user._id),
        actorRole: user.userType,
      };
      await AuditLog.create([{ ...event, createdAt: new Date() }], { session });
      reset = true;
    });
  } finally {
    await session.endSession();
  }
  if (!reset) {
    await auditRequest(req, { action: 'password_reset', result: 'denied', targetId: null });
  }
  return reset;
};

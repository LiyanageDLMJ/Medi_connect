import Job from '../models/Job';
import type { AuthUser } from '../middleware/requireAuth';

/*
 * C-06 record-level ownership and conversation membership helpers (MC-TSP-06).
 * Every helper denies by default.
 */

export const isRecordOwner = (ownerId: unknown, user: AuthUser): boolean =>
  ownerId !== undefined && ownerId !== null && String(ownerId) === user.id;

export const ownsJob = async (jobId: unknown, recruiterId: string): Promise<boolean> => {
  if (!jobId) return false;
  return Boolean(await Job.exists({ _id: jobId, recruiterId }));
};

export const isConversationMember = (
  message: { senderId?: unknown; receiverId?: unknown },
  user: AuthUser
): boolean => isRecordOwner(message.senderId, user) || isRecordOwner(message.receiverId, user);

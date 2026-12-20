import Job from '../models/Job';
import JobApplication from '../models/JobApplication';
import Message from '../models/MessageModel';
import type { AuthUser } from '../middleware/requireAuth';

/*
 * Ownership rules for private files (MC-TSP-04 statement 4, MC-TSP-06 statement 3).
 * Every function denies by default. C-06 owns these rules once it is merged.
 */

const recruiterJobIds = async (recruiterId: string) => {
  const jobs = await Job.find({ recruiterId }).select('_id').lean();
  return jobs.map((job) => job._id);
};

// The applicant, or the recruiter who owns the job.
export const canReadApplicationCv = async (
  user: AuthUser,
  application: { userId: unknown; jobId: unknown }
): Promise<boolean> => {
  if (String(application.userId) === user.id) return true;
  if (user.userType !== 'Recruiter') return false;
  return Boolean(await Job.exists({ _id: application.jobId, recruiterId: user.id }));
};

// The CV owner, or a recruiter who received an application from them.
export const canReadUserCv = async (user: AuthUser, ownerId: string): Promise<boolean> => {
  if (ownerId === user.id) return true;
  if (user.userType !== 'Recruiter') return false;
  const jobId = { $in: await recruiterJobIds(user.id) };
  return Boolean(await JobApplication.exists({ userId: ownerId, jobId }));
};

// The uploader, or the person the uploader sent the file to. The uploader ID is
// part of the stored name, so linking someone else's file in a message gives no access.
export const canReadChatFile = async (user: AuthUser, uploaderId: string, fileUrl: string): Promise<boolean> => {
  if (uploaderId === user.id) return true;
  return Boolean(await Message.exists({ senderId: uploaderId, receiverId: user.id, fileUrl }));
};

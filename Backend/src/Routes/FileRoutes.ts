import express, { Response, NextFunction, RequestHandler } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { Types } from 'mongoose';
import CvDoctorUpdate from '../models/CvUpdate';
import JobApplication from '../models/JobApplication';
import MedicalStudentCv from '../models/MedicalStudentCv';
import { AuthenticatedRequest, AuthUser, requireAuth } from '../middleware/requireAuth';
import { ALL_ROLES, CANDIDATE_ROLES, requireRole } from '../middleware/requireRole';
import { uploadLimiter } from '../middleware/rateLimiters';
import { canReadApplicationCv, canReadChatFile, canReadUserCv } from '../services/fileAccess';
import { cvPathForOwner, readCv, removeCv, saveCv } from '../services/cvStorage';
import { HttpError } from '../utils/httpError';
import { auditRequest } from '../utils/auditLog';

/*
 * The only way to reach an uploaded file. Every route needs a signed-in user and
 * an ownership check, and sends the file as a download.
 */

const router = express.Router();
router.use(requireAuth, requireRole(...ALL_ROLES));

export const UPLOAD_ROOT = path.resolve(__dirname, '../../uploads');
export const CHAT_FILE_PREFIX = '/files/chat/';

// The same reply for a missing file and a forbidden one.
const notAvailable = () => new HttpError(404, 'File not available');

const handle =
  (fn: (req: AuthenticatedRequest & { user: AuthUser }, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next: NextFunction) => {
    fn(req as AuthenticatedRequest & { user: AuthUser }, res).catch(next);
  };

const asDownload = (res: Response, filename: string) => {
  res.attachment(filename);
  res.setHeader('Cache-Control', 'private, no-store');
};

// path.basename removes any folder part, so a stored path cannot leave the folder.
const sendLocalFile = (res: Response, folder: string, storedName: string, downloadName: string) => {
  const name = path.basename(storedName.replace(/\\/g, '/'));
  const fullPath = path.join(folder, name);
  if (!name || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) throw notAvailable();
  asDownload(res, downloadName);
  fs.createReadStream(fullPath).pipe(res);
};

const cvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true);
    else cb(new HttpError(400, 'Only PDF files are allowed.'));
  },
});

// Upload a CV to private storage
router.post(
  '/cv',
  requireRole(...CANDIDATE_ROLES),
  uploadLimiter,
  cvUpload.single('cv'),
  handle(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'A CV file is required.');
    const resumeRawUrl = await saveCv(req.user.id, req.file.buffer);
    try {
      await auditRequest(req, { action: 'cv_file_upload', result: 'success', targetId: req.user.id });
    } catch (error) {
      await removeCv(resumeRawUrl, req.user.id);
      throw error;
    }
    res.status(201).json({ resumeRawUrl });
  })
);

// Download the saved CV of a doctor or medical student
router.get(
  '/cv/:userId',
  handle(async (req, res) => {
    const { userId } = req.params;
    if (!Types.ObjectId.isValid(userId) || !(await canReadUserCv(req.user, userId))) {
      await auditRequest(req, { action: 'file_access', result: 'denied', targetId: null });
      throw notAvailable();
    }

    const cv =
      (await CvDoctorUpdate.findOne({ userId }).sort({ createdAt: -1 }).lean()) ||
      (await MedicalStudentCv.findOne({ userId }).lean());
    const filePath = cv ? cvPathForOwner(cv.resumeRawUrl, userId) : null;
    const content = filePath ? await readCv(filePath) : null;
    if (!content) throw notAvailable();

    asDownload(res, 'cv.pdf');
    res.send(content);
  })
);

// Download the CV attached to a job application
router.get(
  '/applications/:id/cv',
  handle(async (req, res) => {
    const { id } = req.params;
    const application = Types.ObjectId.isValid(id) ? await JobApplication.findById(id).lean() : null;
    if (!application || !(await canReadApplicationCv(req.user, application))) {
      await auditRequest(req, { action: 'file_access', result: 'denied', targetId: null });
      throw notAvailable();
    }
    sendLocalFile(res, UPLOAD_ROOT, application.cv, 'cv.pdf');
  })
);

// Download a chat attachment. Names are <uploader id>-<random id>.<extension>
router.get(
  '/chat/:filename',
  handle(async (req, res) => {
    const { filename } = req.params;
    const match = /^([0-9a-f]{24})-[0-9a-f-]{36}\.[a-z]{3,4}$/.exec(filename);
    if (!match || !(await canReadChatFile(req.user, match[1], CHAT_FILE_PREFIX + filename))) {
      await auditRequest(req, { action: 'file_access', result: 'denied', targetId: null });
      throw notAvailable();
    }
    sendLocalFile(res, path.join(UPLOAD_ROOT, 'chat'), filename, filename.slice(25));
  })
);

export default router;

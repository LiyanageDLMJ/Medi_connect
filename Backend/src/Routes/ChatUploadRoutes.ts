import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { AuthenticatedRequest, requireAuth } from '../middleware/requireAuth';
import { ALL_ROLES, requireRole } from '../middleware/requireRole';
import { HttpError } from '../utils/httpError';
import { CHAT_FILE_PREFIX, UPLOAD_ROOT } from './FileRoutes';

const router = express.Router();

const uploadDir = path.join(UPLOAD_ROOT, 'chat');
fs.mkdirSync(uploadDir, { recursive: true });

// The extension comes from the accepted type, not from the client's filename.
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const uploaderId = (req as AuthenticatedRequest).user!.id;
      cb(null, `${uploaderId}-${crypto.randomUUID()}${EXTENSIONS[file.mimetype]}`);
    },
  }),
  fileFilter: (_req, file, cb) => {
    if (EXTENSIONS[file.mimetype]) cb(null, true);
    else cb(new HttpError(400, 'Unsupported file type.'));
  },
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

// Chat files stay in private storage. FileRoutes serves them to the two
// people in the conversation only.
router.post('/upload', requireAuth, requireRole(...ALL_ROLES), upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ message: 'File missing' });
    return;
  }
  res.json({ fileUrl: CHAT_FILE_PREFIX + req.file.filename });
});

export default router;

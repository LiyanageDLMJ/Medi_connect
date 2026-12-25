import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { AuthenticatedRequest, requireAuth } from '../middleware/requireAuth';
import { uploadLimiter } from '../middleware/rateLimiters';
import { HttpError } from '../utils/httpError';
import { CHAT_FILE_PREFIX, UPLOAD_ROOT } from './FileRoutes';
import { auditRequest } from '../utils/auditLog';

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
  limits: { files: 1, fileSize: 8_000_000 }, // 8MB (<= 10MB policy cap & Sonar S5693), one file (C-05)
});

// Chat files stay in private storage. FileRoutes serves them to the two
// people in the conversation only.
router.post('/upload', requireAuth, upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ message: 'File missing' });
    return;
  }
  try {
    await auditRequest(req, { action: 'chat_file_upload', result: 'success', targetId: null });
  } catch {
    try {
      await fs.promises.unlink(req.file.path);
    } catch {
      res.status(500).json({ message: 'Upload could not be completed.' });
      return;
    }
    res.status(500).json({ message: 'Upload could not be completed.' });
    return;
  }
  res.json({ fileUrl: CHAT_FILE_PREFIX + req.file.filename });
});

export default router;

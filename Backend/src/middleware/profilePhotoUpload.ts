import multer from "multer";
import { PHOTO_TYPES } from "../services/photoStorage";
import { HttpError } from "../utils/httpError";

// Photos are held in memory and sent straight to Supabase, so nothing is written to disk
const profilePhotoUpload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (_req, file, cb) => {
    if (PHOTO_TYPES[file.mimetype]) cb(null, true);
    else cb(new HttpError(400, "Only JPG, PNG, WebP and GIF images are allowed"));
  },
  limits: { files: 1, fileSize: 5 * 1024 * 1024 }, // 5MB
});

export default profilePhotoUpload;

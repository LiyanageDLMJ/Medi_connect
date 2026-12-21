import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";

const makeUpload = (directory: string, allowedMimeTypes: string[], maxBytes: number) => {
  const absoluteDirectory = path.isAbsolute(directory)
    ? directory
    : path.join(process.cwd(), directory);
  fs.mkdirSync(absoluteDirectory, { recursive: true });

  return multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, absoluteDirectory),
      filename: (_req, _file, cb) =>
        cb(null, `${Date.now()}-${crypto.randomBytes(16).toString("hex")}${path.extname(_file.originalname).toLowerCase()}`),
    }),
    fileFilter: (_req, file, cb) =>
      allowedMimeTypes.includes(file.mimetype)
        ? cb(null, true)
        : cb(new Error("Invalid file type")),
    limits: { files: 1, fileSize: maxBytes },
  });
};

export const cvUpload = makeUpload("uploads/cv", ["application/pdf"], 5 * 1024 * 1024);
export const imageUpload = makeUpload("uploads/images", ["image/jpeg", "image/png", "image/webp"], 5 * 1024 * 1024);

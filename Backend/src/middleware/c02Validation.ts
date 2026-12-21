import { NextFunction, Request, Response } from "express";
import fs from "fs";
import { ZodSchema } from "zod";

export const rejectMongoOperators = (req: Request, res: Response, next: NextFunction) => {
  const containsOperator = (value: unknown): boolean => {
    if (!value || typeof value !== "object") return false;
    if (Array.isArray(value)) return value.some(containsOperator);
    return Object.entries(value).some(([key, child]) =>
      key.startsWith("$") || containsOperator(child)
    );
  };

  if (containsOperator(req.body) || containsOperator(req.query)) {
    return res.status(400).json({ message: "Invalid input" });
  }
  next();
};

export const validateBody = (schema: ZodSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid input" });
    req.body = parsed.data;
    next();
  };

export const stripSensitiveProfileFields = (req: Request, _res: Response, next: NextFunction) => {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    delete req.body.password;
    delete req.body.resetPasswordToken;
    delete req.body.resetPasswordExpires;
  }
  next();
};

export const validateQuery = (schema: ZodSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ message: "Invalid query" });
    req.query = parsed.data as any;
    next();
  };

const isPdf = (buffer: Buffer) =>
  buffer.subarray(0, 5).toString("ascii").startsWith("%PDF-");

const isPng = (buffer: Buffer) =>
  buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));

const isJpeg = (buffer: Buffer) =>
  buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

export const validateUploadedFileContent = (allowed: "pdf" | "image") =>
  (req: Request, res: Response, next: NextFunction) => {
    if (!req.file) return res.status(400).json({ message: "File is required" });
    try {
      const header = fs.readFileSync(req.file.path).subarray(0, 16);
      const valid = allowed === "pdf"
        ? isPdf(header)
        : isPng(header) || isJpeg(header);
      if (!valid) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ message: "Invalid file content" });
      }
      next();
    } catch {
      return res.status(400).json({ message: "Invalid file" });
    }
  };

export const validateStorageUrlFileContent = (allowed: "pdf" | "image") =>
  async (req: Request, res: Response, next: NextFunction) => {
    const url = req.body?.resumeRawUrl ?? req.body?.data?.resumeRawUrl;
    if (typeof url !== "string") return res.status(400).json({ message: "Invalid storage URL" });
    try {
      const response = await fetch(url);
      if (!response.ok) return res.status(400).json({ message: "Invalid storage URL" });
      const header = Buffer.from(await response.arrayBuffer()).subarray(0, 16);
      const valid = allowed === "pdf" ? isPdf(header) : isPng(header) || isJpeg(header);
      if (!valid) return res.status(400).json({ message: "Invalid file content" });
      next();
    } catch {
      return res.status(400).json({ message: "Invalid storage URL" });
    }
  };

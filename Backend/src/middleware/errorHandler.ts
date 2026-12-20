import { Request, Response, NextFunction } from 'express';
import { MulterError } from 'multer';
import { HttpError } from '../utils/httpError';

export const GENERIC_ERROR = 'Something went wrong. Please try again later.';

export const notFound = (_req: Request, res: Response) => {
  res.status(404).json({ message: 'Not found' });
};

// Full details go to the server log only. The user gets a generic message.
export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);

  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message });
  }
  if (err instanceof MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    return res
      .status(tooLarge ? 413 : 400)
      .json({ message: tooLarge ? 'The file is too large.' : 'The file could not be accepted.' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ message: 'The request is too large.' });
  }
  if (err?.status === 400) {
    return res.status(400).json({ message: 'The request could not be read.' });
  }

  console.error(`Unhandled error on ${req.method} ${req.path}:`, err);
  return res.status(500).json({ message: GENERIC_ERROR });
};

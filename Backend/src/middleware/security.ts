import { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { getConfig } from '../Config/env';

export const securityHeaders = helmet({
  // The API returns JSON and downloads only, so nothing may be loaded or framed.
  contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] }, useDefaults: false },
});

// In production, refuse anything that did not arrive over TLS.
export const requireHttps = (req: Request, res: Response, next: NextFunction) => {
  if (getConfig().isProduction && !req.secure) {
    res.status(403).json({ message: 'HTTPS is required.' });
    return;
  }
  next();
};

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getConfig } from '../Config/env';

export interface AuthUser {
  id: string;
  userType: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

// Verifies the signed session token and takes the identity only from it.
// C-04 needs this for private files. C-01 extends it to the other routes.
export const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const [scheme, token] = (req.header('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    res.status(401).json({ message: 'Please sign in to continue.' });
    return;
  }
  try {
    const payload = jwt.verify(token, getConfig().jwtSecret, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || !payload.id || !payload.userType) throw new Error('Invalid token payload');
    req.user = { id: String(payload.id), userType: String(payload.userType) };
  } catch {
    res.status(401).json({ message: 'Please sign in to continue.' });
    return;
  }
  next();
};

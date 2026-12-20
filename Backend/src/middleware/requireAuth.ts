import { Request, Response, NextFunction } from 'express';
import { AuthUser, verifySessionToken } from '../services/sessionToken';

export type { AuthUser };

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export const SIGN_IN_REQUIRED = 'Please sign in to continue.';

const bearerToken = (req: Request): string | undefined => {
  const [scheme, token] = (req.header('authorization') ?? '').split(' ');
  return scheme === 'Bearer' ? token : undefined;
};

export const requireAuth = (req: Request, res: Response, next: NextFunction) => {
  const session = verifySessionToken(bearerToken(req));
  if (!session) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    res.status(401).json({ message: SIGN_IN_REQUIRED });
    return;
  }
  (req as AuthenticatedRequest).user = session.user;
  next();
};

export const signedInUser = (req: Request): AuthUser => {
  const { user } = req as AuthenticatedRequest;
  if (!user) throw new Error('signedInUser() was called on a route that does not use requireAuth');
  return user;
};

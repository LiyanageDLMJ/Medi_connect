import jwt from 'jsonwebtoken';
import { getConfig } from '../Config/env';
import { isUserType, UserType } from '../models/UserModel';

export const SESSION_LIFETIME_SECONDS = 60 * 60;

// Pinned, so a token cannot choose "none" or another algorithm.
const ALGORITHM = 'HS256';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

export interface AuthUser {
  id: string;
  userType: UserType;
}

export interface VerifiedSession {
  user: AuthUser;
  expiresAtMs: number;
}

export const issueSessionToken = (user: AuthUser): string =>
  jwt.sign({ id: user.id, userType: user.userType }, getConfig().jwtSecret, {
    algorithm: ALGORITHM,
    expiresIn: SESSION_LIFETIME_SECONDS,
  });

export const verifySessionToken = (token: unknown): VerifiedSession | null => {
  if (typeof token !== 'string' || token === '') return null;
  try {
    const payload = jwt.verify(token, getConfig().jwtSecret, { algorithms: [ALGORITHM] });
    if (typeof payload === 'string') return null;
    const { id, userType, exp } = payload;
    if (typeof id !== 'string' || !OBJECT_ID.test(id) || !isUserType(userType) || typeof exp !== 'number') {
      return null;
    }
    return { user: { id, userType }, expiresAtMs: exp * 1000 };
  } catch {
    return null;
  }
};

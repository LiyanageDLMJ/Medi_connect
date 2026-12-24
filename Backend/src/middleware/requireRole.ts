import { Request, Response, NextFunction, RequestHandler } from 'express';
import { isUserType, USER_TYPES, UserType } from '../models/UserModel';
import { signedInUser } from './requireAuth';

/*
 * C-06 Role-Based Access Control (MC-TSP-06).
 * Denies by default whenever no approved role matches the signed-in user's token.
 */

export const ACCESS_DENIED = 'Access denied.';
export const ROLE_IMMUTABLE = 'User role cannot be changed.';

export const ALL_ROLES: readonly UserType[] = USER_TYPES;
export const CANDIDATE_ROLES: readonly UserType[] = ['Doctor', 'MedicalStudent'];
export const EMPLOYER_ROLES: readonly UserType[] = ['Recruiter', 'EducationalInstitute'];

const ROLE_OVERRIDE_FIELDS = ['userType', 'role', 'isAdmin', 'permissions', 'privileges', '__t'] as const;

export const requireRole = (...allowedRoles: UserType[]): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    const user = signedInUser(req);
    if (
      allowedRoles.length === 0 ||
      !isUserType(user.userType) ||
      !allowedRoles.includes(user.userType)
    ) {
      res.status(403).json({ message: ACCESS_DENIED });
      return;
    }
    next();
  };

// Blocks attempts to change role or inject privilege attributes on profile updates (TM-06-01).
export const rejectRoleChange: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    const hasRoleField = ROLE_OVERRIDE_FIELDS.some((field) =>
      Object.prototype.hasOwnProperty.call(req.body, field)
    );
    if (hasRoleField) {
      res.status(403).json({ message: ROLE_IMMUTABLE });
      return;
    }
  }
  next();
};

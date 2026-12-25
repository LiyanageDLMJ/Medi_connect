import { Request, Response } from 'express';
import { Model } from 'mongoose';
import { getConfig } from '../../Config/env';
import User, { isUserType, UserType } from '../../models/UserModel';
import Doctor from '../../models/DoctorModel';
import EducationalInstitute from '../../models/EducationalInstituteModel';
import Recruiter from '../../models/RecruiterModel';
import MedicalStudent from '../../models/MedicalStudentModel';
import { isEmailEnabled, sendPasswordResetEmail } from '../../services/mailer';
import { hashPassword, meetsPasswordPolicy, passwordMatches, PASSWORD_RULE } from '../../services/passwords';
import {
  createResetToken,
  isResetTokenFormat,
  redeemResetToken,
  RESET_LINK_LIFETIME_MINUTES,
} from '../../services/passwordReset';
import { issueSessionToken, SESSION_LIFETIME_SECONDS } from '../../services/sessionToken';
import { SENSITIVE_FIELDS } from '../../utils/sensitiveFields';
import { auditMutation, auditRequest, buildAuditEvent, writeAuditEvent } from '../../utils/auditLog';

const INVALID_LOGIN = 'Incorrect email or password.';
const RESET_REQUESTED = 'If an account exists for this email, a password reset link has been sent to it.';
const INVALID_RESET_LINK = 'This reset link is invalid or has expired. Please request a new one.';

const userModels: Record<UserType, Model<any>> = {
  Doctor,
  MedicalStudent,
  Recruiter,
  EducationalInstitute,
};

const REQUIRED_PROFILE_FIELDS: Record<UserType, string[]> = {
  Recruiter: ['companyName', 'companyType', 'position', 'contactNumber'],
  Doctor: ['name', 'profession', 'specialty', 'location', 'higherEducation'],
  MedicalStudent: ['name', 'currentInstitute', 'yearOfStudy', 'fieldOfStudy'],
  EducationalInstitute: ['name', 'instituteType', 'accreditation', 'establishedYear'],
};

const USER_TYPE_ALIASES: Record<string, UserType> = {
  doctor: 'Doctor',
  medical_student: 'MedicalStudent',
  recruiter: 'Recruiter',
  educational_institute: 'EducationalInstitute',
};

const toUserType = (value: string): UserType | undefined => {
  if (isUserType(value)) return value;
  const normalized = value.toLowerCase();
  return Object.prototype.hasOwnProperty.call(USER_TYPE_ALIASES, normalized)
    ? USER_TYPE_ALIASES[normalized]
    : undefined;
};

const normalizeEmail = (email: string) => email.toLowerCase().trim();

const isMissing = (value: unknown) =>
  value === undefined || value === null || (typeof value === 'number' ? Number.isNaN(value) : String(value).trim() === '');

export const register = async (req: Request, res: Response) => {
  const { email, password, confirmPassword, userType: requestedType, ...profileFields } = req.body ?? {};

  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || typeof requestedType !== 'string') {
    await auditRequest(req, { action: 'registration', result: 'denied', targetId: null });
    return res.status(400).json({ message: 'All fields are required' });
  }
  if (password !== confirmPassword) {
    await auditRequest(req, { action: 'registration', result: 'denied', targetId: null });
    return res.status(400).json({ message: 'Passwords do not match' });
  }
  if (!meetsPasswordPolicy(password)) {
    await auditRequest(req, { action: 'registration', result: 'denied', targetId: null });
    return res.status(400).json({ message: PASSWORD_RULE });
  }
  const userType = toUserType(requestedType);
  if (!userType) {
    await auditRequest(req, { action: 'registration', result: 'denied', targetId: null });
    return res.status(400).json({ message: 'Invalid user type' });
  }

  for (const field of [...SENSITIVE_FIELDS, '_id', 'role', 'isAdmin', 'permissions', 'privileges', '__t']) {
    delete profileFields[field];
  }
  if (userType === 'EducationalInstitute') {
    if (profileFields.establishedYear) profileFields.establishedYear = Number.parseInt(String(profileFields.establishedYear), 10);
    if (profileFields.instituteName) profileFields.name = profileFields.instituteName;
  }

  const missingFields = REQUIRED_PROFILE_FIELDS[userType].filter((field) => isMissing(profileFields[field]));
  if (missingFields.length > 0) {
    await auditRequest(req, { action: 'registration', result: 'denied', targetId: null });
    return res.status(400).json({ message: `Missing required fields for ${userType}`, missingFields });
  }

  const normalizedEmail = normalizeEmail(email);
  if (await User.exists({ email: normalizedEmail })) {
    await auditRequest(req, { action: 'registration', result: 'denied', targetId: null });
    return res.status(400).json({ message: 'Email is already registered' });
  }

  const UserModel = userModels[userType];
  const newUser = new UserModel({
    ...profileFields,
    email: normalizedEmail,
    password: await hashPassword(password),
    userType,
  });
  try {
    await auditMutation(
      req,
      { action: 'registration', targetId: String(newUser._id) },
      async (session) => {
        await newUser.save({ session });
        return newUser;
      },
      { actorId: String(newUser._id), actorRole: newUser.userType },
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'ValidationError') {
      return res.status(400).json({ message: 'Some details are not valid. Please check the form.' });
    }
    throw err;
  }

  return res.status(201).json({
    message: 'User registered successfully',
    user: { id: newUser._id, email: newUser.email, userType: newUser.userType },
  });
};

export const login = async (req: Request, res: Response) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
    await auditRequest(req, { action: 'sign_in', result: 'denied', targetId: null });
    return res.status(401).json({ message: INVALID_LOGIN });
  }

  const user = await User.findOne({ email: normalizeEmail(email) }).select('+password');
  const isPasswordCorrect = await passwordMatches(password, user?.password);
  if (!user || !isPasswordCorrect || !isUserType(user.userType)) {
    await auditRequest(req, { action: 'sign_in', result: 'denied', targetId: null });
    return res.status(401).json({ message: INVALID_LOGIN });
  }

  await writeAuditEvent({
    ...buildAuditEvent(req, { action: 'sign_in', result: 'success', targetId: String(user._id) }),
    actorId: String(user._id),
    actorRole: user.userType,
  });

  const sessionUser = { id: String(user._id), userType: user.userType };
  return res.status(200).json({
    message: 'Login successful',
    token: issueSessionToken(sessionUser),
    expiresIn: SESSION_LIFETIME_SECONDS,
    user: { ...sessionUser, email: user.email },
  });
};

const resetLinkFor = (token: string) => `${getConfig().frontendUrl}/reset-password#token=${token}`;

export const forgotPassword = async (req: Request, res: Response) => {
  const { email } = req.body ?? {};
  if (typeof email !== 'string' || !email.trim()) {
    await auditRequest(req, { action: 'password_reset_request', result: 'denied', targetId: null });
    return res.status(400).json({ message: 'Email is required' });
  }
  if (!isEmailEnabled()) {
    await auditRequest(req, { action: 'password_reset_request', result: 'failure', targetId: null });
    return res.status(503).json({ message: 'Password reset is not available right now.' });
  }

  const user = await User.findOne({ email: normalizeEmail(email) }).select('email').lean();
  if (user) {
    const token = await createResetToken(user._id, req);
    if (token) {
      void sendPasswordResetEmail({
        to: user.email,
        resetLink: resetLinkFor(token),
        expiresInMinutes: RESET_LINK_LIFETIME_MINUTES,
      }).catch((err: unknown) => {
        console.error('Password reset email could not be sent:', err instanceof Error ? err.name : 'unknown error');
      });
    }
  } else {
    await auditRequest(req, {
      action: 'password_reset_request',
      result: 'success',
      targetId: null,
    });
  }
  return res.status(200).json({ message: RESET_REQUESTED });
};

export const resetPassword = async (req: Request, res: Response) => {
  const { token, newPassword } = req.body ?? {};
  if (!isResetTokenFormat(token)) {
    await auditRequest(req, { action: 'password_reset', result: 'denied', targetId: null });
    return res.status(400).json({ message: INVALID_RESET_LINK });
  }
  if (!meetsPasswordPolicy(newPassword)) {
    await auditRequest(req, { action: 'password_reset', result: 'denied', targetId: null });
    return res.status(400).json({ message: PASSWORD_RULE });
  }

  const isReset = await redeemResetToken(token, await hashPassword(newPassword), req);
  if (!isReset) {
    return res.status(400).json({ message: INVALID_RESET_LINK });
  }
  return res.status(200).json({ message: 'Your password has been reset. Please sign in.' });
};

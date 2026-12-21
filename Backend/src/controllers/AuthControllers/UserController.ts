import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import User from '../../models/UserModel'; // Base User model
import Doctor from '../../models/DoctorModel'; // Doctor model
import EducationalInstitute from '../../models/EducationalInstituteModel'; // Educational Institute model
import Recruiter from '../../models/RecruiterModel'; // Recruiter model
import MedicalStudent from '../../models/MedicalStudentModel'; // Medical Student model
import crypto from 'crypto';
import { Document } from 'mongoose';
import { auditRequest, buildAuditEvent, writeAuditEvent } from '../../utils/auditLog';
const userModels: { [key: string]: any } = {
  Doctor: Doctor,
  MedicalStudent: MedicalStudent,
  Recruiter: Recruiter,
  EducationalInstitute: EducationalInstitute,
};

// Normalize userType to match discriminator keys
const normalizeUserType = (userType: string) => {
  const mapping: { [key: string]: string } = {
    doctor: 'Doctor',
    medical_student: 'MedicalStudent',
    recruiter: 'Recruiter',
    educational_institute: 'EducationalInstitute',
  };
  return mapping[userType.toLowerCase()] || userType;
};

// Register a new user
export const register = async (req: Request, res: Response) => {
  try {
    const { email, password, confirmPassword, userType, ...otherFields } = req.body;

    // Validate required fields
    if (!email || !password || !confirmPassword || !userType) {
      return res.status(400).json({ message: 'All fields are required' });
    }
    // Password confirmation
    if (password !== confirmPassword) {
      return res.status(400).json({ message: 'Passwords do not match' });
    }
    // Enforce minimum password length
    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long' });
    }
    // Always lowercase email
    const normalizedEmail = email.toLowerCase().trim();
    // Normalize userType
    const normalizedUserType = normalizeUserType(userType);
    
    // Check if the userType is valid
    if (!userModels[normalizedUserType]) {
      return res.status(400).json({ message: 'Invalid user type' });
    }

    // Check if the email is already registered
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({ message: 'Email is already registered' });
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Prepare user data
    const userPayload = {
      email: normalizedEmail,
      password: hashedPassword,
      userType: normalizedUserType,
      ...otherFields, // Additional fields specific to the user type
    };

    // Convert establishedYear to number for EducationalInstitute
    if (normalizedUserType === 'EducationalInstitute' && userPayload.establishedYear) {
      userPayload.establishedYear = parseInt(userPayload.establishedYear as string, 10);
    }

    // Map instituteName to name for EducationalInstitute
    if (normalizedUserType === 'EducationalInstitute' && userPayload.instituteName) {
      userPayload.name = userPayload.instituteName;
    }

    // Validate required fields for discriminator
    const Model = userModels[normalizedUserType];
    
    // Manual validation for each user type
    let missingFields: string[] = [];
    
    if (normalizedUserType === 'Recruiter') {
      const requiredFields = ['companyName', 'companyType', 'position', 'contactNumber'];
      missingFields = requiredFields.filter(field => !userPayload[field] || userPayload[field].trim() === '');
    } else if (normalizedUserType === 'Doctor') {
      const requiredFields = ['name', 'profession', 'specialty', 'location', 'higherEducation'];
      missingFields = requiredFields.filter(field => !userPayload[field] || userPayload[field].trim() === '');
    } else if (normalizedUserType === 'MedicalStudent') {
      const requiredFields = ['name', 'currentInstitute', 'yearOfStudy', 'fieldOfStudy'];
      missingFields = requiredFields.filter(field => !userPayload[field] || userPayload[field].trim() === '');
    } else if (normalizedUserType === 'EducationalInstitute') {
      const requiredFields = ['name', 'instituteType', 'accreditation', 'establishedYear'];
      missingFields = requiredFields.filter(field => {
        if (field === 'establishedYear') {
          return !userPayload[field] || isNaN(userPayload[field] as number);
        }
        return !userPayload[field] || userPayload[field].toString().trim() === '';
      });
    }
    
    if (missingFields.length > 0) {
      return res.status(400).json({ message: `Missing required fields for ${normalizedUserType}`, missingFields });
    }

    // Create and save user
    let newUser;
    try {
      newUser = new Model(userPayload);
      await newUser.save();
      try {
        await writeAuditEvent({
          ...buildAuditEvent(req, { action: 'registration', result: 'success', targetId: String(newUser._id) }),
          actorId: String(newUser._id),
          actorRole: newUser.userType,
        });
      } catch (auditError) {
        await Model.findByIdAndDelete(newUser._id);
        throw auditError;
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'name' in err && err.name === 'ValidationError') {
        return res.status(400).json({ message: 'Validation error' });
      }
      throw err;
    }

    // Return user data without sensitive information
    const userData = {
      id: newUser._id,
      email: newUser.email,
      userType: newUser.userType,
    };

    res.status(201).json({
      message: 'User registered successfully',
      user: userData,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'ValidationError') {
      return res.status(400).json({ message: 'Validation error' });
    }
    res.status(500).json({ message: 'An error occurred during registration' });
  }
};

// Login a user
export const login = async (req: Request, res: Response) => {
  try {
    let { email, password } = req.body;
    email = (email || '').toLowerCase().trim();

    // Validate required fields
    if (!email || !password) {
      await auditRequest(req, { action: 'sign_in', result: 'denied', targetId: null });
      return res.status(400).json({ message: 'Email and password are required' });
    }

    // Check if the user exists
    const user = await User.findOne({ email });
    if (!user) {
      await auditRequest(req, { action: 'sign_in', result: 'denied', targetId: null });
      return res.status(404).json({ message: 'User not found' });
    }

    // Compare the password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      await auditRequest(req, { action: 'sign_in', result: 'denied', targetId: String(user._id) });
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    await writeAuditEvent({
      ...buildAuditEvent(req, { action: 'sign_in', result: 'success', targetId: String(user._id) }),
      actorId: String(user._id),
      actorRole: user.userType,
    });

    // Generate a JWT token
    const token = jwt.sign(
      { id: user._id, email: user.email, userType: user.userType },
      process.env.JWT_SECRET || 'your_jwt_secret', // Replace with a secure secret in production
      { expiresIn: '1h' }
    );

    res.status(200).json({
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        email: user.email,
        userType: user.userType,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'An error occurred during login' });
  }
};

// Forgot Password Controller
export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) {
      await auditRequest(req, { action: 'password_reset_request', result: 'denied', targetId: null });
      return res.status(400).json({ message: 'Email is required' });
    }
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      await auditRequest(req, { action: 'password_reset_request', result: 'success', targetId: null });
      return res.json({ message: 'If the account exists, a password reset link will be sent.' });
    }

    // Generate a reset token and expiry
    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetTokenExpiry = Date.now() + 1000 * 60 * 30; // 30 minutes
    const previousResetToken = (user as any).resetPasswordToken;
    const previousResetExpiry = (user as any).resetPasswordExpires;
    (user as any).resetPasswordToken = resetToken;
    (user as any).resetPasswordExpires = resetTokenExpiry;
    await user.save();
    try {
      await auditRequest(req, { action: 'password_reset_request', result: 'success', targetId: String(user._id) });
    } catch (auditError) {
      (user as any).resetPasswordToken = previousResetToken;
      (user as any).resetPasswordExpires = previousResetExpiry;
      await user.save();
      throw auditError;
    }

    // Create reset link
    const resetLink = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${resetToken}&email=${encodeURIComponent(user.email)}`;

    // Setup nodemailer transporter (Gmail SMTP for demo)
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    // Send email
    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: user.email,
      subject: 'Password Reset Request',
      html: `<p>You requested a password reset. Click the link below to reset your password:</p><p><a href="${resetLink}">${resetLink}</a></p><p>If you did not request this, please ignore this email.</p>`,
    });

    res.json({ message: 'If the account exists, a password reset link will be sent.' });
  } catch (err) {
    res.status(500).json({ message: 'An error occurred while processing the password reset request' });
  }
};

// Reset Password Controller
export const resetPassword = async (req: Request, res: Response) => {
  try {
    const { email, token, newPassword } = req.body;
    if (!email || !token || !newPassword) {
      await auditRequest(req, { action: 'password_reset', result: 'denied', targetId: null });
      return res.status(400).json({ message: 'Missing required fields' });
    }
    const user = await User.findOne({ email: email.toLowerCase().trim(), resetPasswordToken: token });
    if (!user) {
      await auditRequest(req, { action: 'password_reset', result: 'denied', targetId: null });
      return res.status(400).json({ message: 'Invalid or expired reset token' });
    }
    if (!(user as any).resetPasswordExpires || (user as any).resetPasswordExpires < Date.now()) {
      await auditRequest(req, { action: 'password_reset', result: 'denied', targetId: String(user._id) });
      return res.status(400).json({ message: 'Reset token has expired' });
    }
    // Hash new password
    const previousPassword = user.password;
    const previousResetToken = (user as any).resetPasswordToken;
    const previousResetExpiry = (user as any).resetPasswordExpires;
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    (user as any).resetPasswordToken = '';
    (user as any).resetPasswordExpires = null;
    await user.save();
    try {
      await writeAuditEvent({
        ...buildAuditEvent(req, { action: 'password_reset', result: 'success', targetId: String(user._id) }),
        actorId: String(user._id),
        actorRole: user.userType,
      });
    } catch (auditError) {
      user.password = previousPassword;
      (user as any).resetPasswordToken = previousResetToken;
      (user as any).resetPasswordExpires = previousResetExpiry;
      await user.save();
      throw auditError;
    }
    res.json({ message: 'Password has been reset successfully.' });
  } catch (err) {
    res.status(500).json({ message: 'An error occurred while resetting the password' });
  }
};
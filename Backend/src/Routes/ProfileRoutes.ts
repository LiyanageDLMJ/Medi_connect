import express from 'express';
import { Request, Response, NextFunction } from 'express';
import User from '../models/UserModel';
import upload from '../middleware/profilePhotoUpload';
import { deletePhoto, savePhoto } from '../services/photoStorage';
import { SENSITIVE_FIELDS, toPublicProfile } from '../utils/sensitiveFields';

const router = express.Router();

// Extend Express request to include userId added by auth middleware
interface AuthRequest extends Request {
  userId?: string;
}

// TODO: replace with proper JWT auth middleware
const mockAuth = (req: Request, _res: Response, next: NextFunction) => {
  // expect header "x-user-id" for simplicity
  (req as AuthRequest).userId = req.header('x-user-id') || undefined;
  next();
};

// Get current user's profile
router.get('/', mockAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId;
    if (!userId) return res.status(401).json({ message: 'Unauthenticated' });
    const user = await User.findById(userId).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    // Map currentInstitute to school for MedicalStudent
    if (user.userType === 'MedicalStudent' && (user as any).currentInstitute) {
      (user as any).school = (user as any).currentInstitute;
    }
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Get specific user's profile by ID (for chat app)
router.get('/:userId', async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId;
    if (!userId) return res.status(400).json({ message: 'User ID is required' });
    
    const user = await User.findById(userId).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    // Map currentInstitute to school for MedicalStudent
    if (user.userType === 'MedicalStudent' && (user as any).currentInstitute) {
      (user as any).school = (user as any).currentInstitute;
    }
    
    res.json(toPublicProfile(user));
  } catch (err) {
    console.error('Get user profile error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update profile (with photo upload)
router.put('/', mockAuth, upload.single('photo'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId;
    if (!userId) return res.status(401).json({ message: 'Unauthenticated' });
    
    const updateData: any = { ...req.body };
    // Password and reset data change only through the password reset flow
    SENSITIVE_FIELDS.forEach((field) => delete updateData[field]);
    console.log('Profile update request for user', userId, 'with data:', updateData); // DEBUG LOG
    console.log('Contact number in request:', updateData.contactNumber); // DEBUG LOG for contact number
    
    if (req.file) {
      updateData.photoUrl = await savePhoto(userId, req.file);
    }
    
    // If user is MedicalStudent and school is provided, update currentInstitute as well
    const user = await User.findById(userId);
    if (user && user.userType === 'MedicalStudent') {
      if (updateData.school) {
        updateData.currentInstitute = updateData.school;
      }
      if (updateData.fieldOfStudy) {
        updateData.field_of_study = updateData.fieldOfStudy;
      }
    }
    
    const updatedUser = await User.findByIdAndUpdate(userId, updateData, { new: true }).lean();
    console.log('Updated user contact number:', (updatedUser as any)?.contactNumber); // DEBUG LOG

    // Map currentInstitute to school for MedicalStudent
    if (updatedUser && updatedUser.userType === 'MedicalStudent') {
      if ((updatedUser as any).currentInstitute) {
        (updatedUser as any).school = (updatedUser as any).currentInstitute;
      }
      if ((updatedUser as any).field_of_study) {
        (updatedUser as any).fieldOfStudy = (updatedUser as any).field_of_study;
      }
    }
    
    res.json({ 
      message: 'Profile updated successfully', 
      user: updatedUser,
      photoUploaded: !!req.file
    });
    
  } catch (err) {
    console.error('Profile update error:', err);
    
    res.status(500).json({ 
      message: 'Server error'
    });
  }
});

// Delete current user's account
router.delete('/', mockAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId;
    const { reason } = req.body;
    if (!userId) return res.status(401).json({ message: 'Unauthenticated' });
    
    const user = await User.findById(userId);
    await deletePhoto(userId, user?.photoUrl);
    
    // Optionally log the reason for auditing
    if (reason) {
      console.log(`User ${userId} deleted their account. Reason: ${reason}`);
      // You could also save this to a DB collection if needed
    }
    
    await User.findByIdAndDelete(userId);
    res.json({ message: 'Account deleted successfully' });
    
  } catch (err) {
    console.error('Account deletion error:', err);
    res.status(500).json({ 
      message: 'Server error'
    });
  }
});

export default router;

import express from 'express';
import { Request, Response } from 'express';
import User from '../models/UserModel';
import upload from '../middleware/profilePhotoUpload';
import { profileUploadLimiter } from '../middleware/rateLimiters';
import { signedInUser } from '../middleware/requireAuth';
import { ALL_ROLES, rejectRoleChange, requireRole } from '../middleware/requireRole';
import { deletePhoto, savePhoto } from '../services/photoStorage';
import { toPublicProfile } from '../utils/sensitiveFields';
import { stripSensitiveProfileFields, validateBody } from '../middleware/c02Validation';
import { profileUpdateSchema } from '../validation/c02Schemas';
import { auditMutation, auditRequest } from '../utils/auditLog';

const router = express.Router();
router.use(requireRole(...ALL_ROLES));

router.get('/', async (req: Request, res: Response) => {
  try {
    const userId = signedInUser(req).id;
    const user = await User.findById(userId).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.userType === 'MedicalStudent' && (user as any).currentInstitute) {
      (user as any).school = (user as any).currentInstitute;
    }
    res.json(user);
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

router.get('/:userId', async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.params.userId).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.userType === 'MedicalStudent' && (user as any).currentInstitute) {
      (user as any).school = (user as any).currentInstitute;
    }
    res.json(toPublicProfile(user));
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

router.put(
  '/',
  upload.single('photo'),
  rejectRoleChange,
  stripSensitiveProfileFields,
  validateBody(profileUpdateSchema),
  async (req: Request, res: Response) => {
    let ownerId: string | undefined;
    let uploadedPhoto: string | undefined;
    try {
      const userId = signedInUser(req).id;
      ownerId = userId;
      const updateData: Record<string, unknown> = { ...req.body };
      if (req.file) {
        uploadedPhoto = await savePhoto(userId, req.file);
        updateData.photoUrl = uploadedPhoto;
      }

      const user = await User.findById(userId);
      if (user?.userType === 'MedicalStudent') {
        if (updateData.school) updateData.currentInstitute = updateData.school;
        if (updateData.fieldOfStudy) updateData.field_of_study = updateData.fieldOfStudy;
      }

      const updatedUser = await auditMutation(
        req,
        { action: 'profile_update', targetId: userId },
        async (session) => User.findByIdAndUpdate(userId, updateData, { new: true, session }).lean(),
      );
      if (!updatedUser) return res.status(404).json({ message: 'User not found' });
      uploadedPhoto = undefined;
      if (updatedUser?.userType === 'MedicalStudent') {
        if ((updatedUser as any).currentInstitute) (updatedUser as any).school = (updatedUser as any).currentInstitute;
        if ((updatedUser as any).field_of_study) (updatedUser as any).fieldOfStudy = (updatedUser as any).field_of_study;
      }
      res.json({ message: 'Profile updated successfully', user: updatedUser, photoUploaded: !!req.file });
    } catch {
      if (ownerId && uploadedPhoto) await deletePhoto(ownerId, uploadedPhoto);
      res.status(500).json({ message: 'Server error' });
    }
  },
);

router.delete('/', async (req: Request, res: Response) => {
  try {
    const userId = signedInUser(req).id;
    const user = await User.findById(userId);
    if (!user) {
      await auditRequest(req, { action: 'profile_delete', result: 'failure', targetId: userId });
      return res.status(404).json({ message: 'User not found' });
    }
    await auditMutation(req, { action: 'profile_delete', targetId: userId }, async (session) => {
      await User.findByIdAndDelete(userId, { session });
    });
    await deletePhoto(userId, user?.photoUrl);
    res.json({ message: 'Account deleted successfully' });
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;

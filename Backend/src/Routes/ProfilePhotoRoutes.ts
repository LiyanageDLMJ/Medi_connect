import express from 'express';
import { uploadProfilePhoto, deleteProfilePhoto, getProfilePhoto } from '../controllers/AuthControllers/ProfilePhotoController';
import profilePhotoUpload from '../middleware/profilePhotoUpload';
import { ALL_ROLES, requireRole } from '../middleware/requireRole';

const router = express.Router();
router.use(requireRole(...ALL_ROLES));

router.post('/upload', profilePhotoUpload.single('profilePhoto'), uploadProfilePhoto);
router.delete('/', deleteProfilePhoto);

// Get profile photo
router.get('/:userId', getProfilePhoto);

export default router; 
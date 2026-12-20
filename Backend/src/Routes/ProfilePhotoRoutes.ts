import express from 'express';
import { uploadProfilePhoto, deleteProfilePhoto, getProfilePhoto } from '../controllers/AuthControllers/ProfilePhotoController';
import profilePhotoUpload from '../middleware/profilePhotoUpload';

const router = express.Router();

router.post('/upload', profilePhotoUpload.single('profilePhoto'), uploadProfilePhoto);
router.delete('/', deleteProfilePhoto);

// Get profile photo
router.get('/:userId', getProfilePhoto);

export default router; 
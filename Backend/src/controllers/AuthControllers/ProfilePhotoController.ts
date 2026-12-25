import { Request, Response } from 'express';
import { deletePhoto, savePhoto } from '../../services/photoStorage';
import User from '../../models/UserModel';
import { signedInUser } from '../../middleware/requireAuth';
import { auditMutation } from '../../utils/auditLog';

export const uploadProfilePhoto = async (req: Request, res: Response) => {
  let photoUrl: string | undefined;
  let ownerId: string | undefined;
  try {
    if (!req.file) {
      return res.status(400).json({ 
        success: false, 
        message: 'No file uploaded' 
      });
    }

    const userId = signedInUser(req).id;
    ownerId = String(userId);

    // Check if user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        message: 'User not found' 
      });
    }

    photoUrl = await savePhoto(ownerId, req.file);

    // Update user's photoUrl in database
    const updatedUser = await auditMutation(
      req,
      { action: 'profile_photo_update', targetId: String(userId) },
      (session) => User.findByIdAndUpdate(
        userId,
        { photoUrl },
        { new: true, runValidators: true, session },
      ),
    );

    res.status(200).json({
      success: true,
      message: 'Profile photo uploaded successfully',
      data: {
        photoUrl,
        user: {
          id: updatedUser?._id,
          name: updatedUser?.name,
          email: updatedUser?.email,
          userType: updatedUser?.userType
        }
      }
    });

  } catch (error) {
    console.error('Profile photo upload error:', error instanceof Error ? error.name : 'unknown error');
    if (photoUrl && ownerId) await deletePhoto(ownerId, photoUrl);
    
    res.status(500).json({
      success: false,
      message: 'Failed to upload profile photo'
    });
  }
};

export const deleteProfilePhoto = async (req: Request, res: Response) => {
  try {
    const userId = signedInUser(req).id;

    // Check if user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        message: 'User not found' 
      });
    }

    const updatedUser = await auditMutation(
      req,
      { action: 'profile_photo_delete', targetId: String(userId) },
      (session) => User.findByIdAndUpdate(
        userId,
        { photoUrl: '' },
        { new: true, runValidators: true, session },
      ),
    );
    await deletePhoto(String(userId), user.photoUrl);

    res.status(200).json({
      success: true,
      message: 'Profile photo deleted successfully',
      data: {
        user: {
          id: updatedUser?._id,
          name: updatedUser?.name,
          email: updatedUser?.email,
          userType: updatedUser?.userType,
          photoUrl: updatedUser?.photoUrl
        }
      }
    });

  } catch (error) {
    console.error('Profile photo deletion error:', error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({
      success: false,
      message: 'Failed to delete profile photo'
    });
  }
};

export const getProfilePhoto = async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId;
    if (!userId) {
      return res.status(400).json({ 
        success: false, 
        message: 'User ID is required' 
      });
    }

    const user = await User.findById(userId).select('photoUrl name');
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        message: 'User not found' 
      });
    }

    res.status(200).json({
      success: true,
      data: {
        photoUrl: user.photoUrl,
        name: user.name
      }
    });

  } catch (error) {
    console.error('Get profile photo error:', error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({
      success: false,
      message: 'Failed to get profile photo'
    });
  }
}; 
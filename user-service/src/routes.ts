import express from 'express';
import {
  registerUser,
  userLogin,
  changePassword,
  userDetails,
  updateProfile,
  uploadResume,
  getResume,
  downloadResume,
  updateResumeSections,
  deleteResume,
} from './controller/userController';
import authMiddleware from './middleware/auth';
import {
  uploadResume as resumeUpload,
  handleResumeUploadError,
  requireJobSeeker,
} from './middleware/resumeUpload';
import {
  uploadProfilePicture,
  handleProfilePictureUploadError,
} from './middleware/profilePictureUpload';

const router = express.Router();

router.post('/register', registerUser);
router.post('/login', userLogin);
router.patch('/change-password', authMiddleware, changePassword);
router.get('/user-details', authMiddleware, userDetails);
router.patch('/profile', authMiddleware, uploadProfilePicture, handleProfilePictureUploadError, updateProfile);
router.post('/resume', authMiddleware, requireJobSeeker, resumeUpload, handleResumeUploadError, uploadResume);
router.get('/resume', authMiddleware, requireJobSeeker, getResume);
router.get('/resume/file', authMiddleware, requireJobSeeker, downloadResume);
router.patch('/resume', authMiddleware, requireJobSeeker, updateResumeSections);
router.delete('/resume', authMiddleware, requireJobSeeker, deleteResume);

export default router;

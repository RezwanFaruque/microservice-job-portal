import express from 'express';
import {
  adminLogin,
  adminDetails,
  adminLogout,
  updateAdminProfile,
  changeAdminPassword,
  createAdmin,
  getAdmins,
  getAdminById,
  updateAdmin,
  updateAdminStatus,
  resetAdminPassword,
  deleteAdmin,
} from './controller/adminController';
import {
  getDashboardStats,
  getUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
  deleteUser,
  getUserResume,
  downloadUserResume,
} from './controller/adminUserController';
import adminAuthMiddleware, { requireSuperAdmin } from './middleware/adminAuth';

const router = express.Router();

router.post('/login', adminLogin);
router.post('/logout', adminAuthMiddleware, adminLogout);
router.get('/details', adminAuthMiddleware, adminDetails);
router.patch('/profile', adminAuthMiddleware, updateAdminProfile);
router.patch('/change-password', adminAuthMiddleware, changeAdminPassword);

router.get('/dashboard', adminAuthMiddleware, getDashboardStats);

router.get('/admins', adminAuthMiddleware, requireSuperAdmin, getAdmins);
router.post('/admins', adminAuthMiddleware, requireSuperAdmin, createAdmin);
router.get('/admins/:id', adminAuthMiddleware, requireSuperAdmin, getAdminById);
router.patch('/admins/:id', adminAuthMiddleware, requireSuperAdmin, updateAdmin);
router.patch('/admins/:id/status', adminAuthMiddleware, requireSuperAdmin, updateAdminStatus);
router.patch('/admins/:id/password', adminAuthMiddleware, requireSuperAdmin, resetAdminPassword);
router.delete('/admins/:id', adminAuthMiddleware, requireSuperAdmin, deleteAdmin);

router.get('/users', adminAuthMiddleware, getUsers);
router.post('/users', adminAuthMiddleware, createUser);
router.get('/users/:id/resume/file', adminAuthMiddleware, downloadUserResume);
router.get('/users/:id/resume', adminAuthMiddleware, getUserResume);
router.get('/users/:id', adminAuthMiddleware, getUserById);
router.patch('/users/:id/status', adminAuthMiddleware, updateUserStatus);
router.patch('/users/:id/password', adminAuthMiddleware, resetUserPassword);
router.patch('/users/:id', adminAuthMiddleware, updateUser);
router.delete('/users/:id', adminAuthMiddleware, deleteUser);

export default router;

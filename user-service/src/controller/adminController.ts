import bcrypt from 'bcrypt';
import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { FilterQuery, Types } from 'mongoose';
import Admin, { type IAdmin } from '../models/Admin';
import { isDuplicateKeyError } from '../utils/errors';
import { escapeRegex, isValidObjectId, parsePagination, routeParam } from '../utils/query';
import { isAdminRole, isEmail, queryString } from '../utils/validate';

function toPlainAdmin(adminDoc: object): Record<string, unknown> {
  const source = 'toObject' in adminDoc && typeof (adminDoc as { toObject?: unknown }).toObject === 'function'
    ? (adminDoc as { toObject: () => object }).toObject()
    : adminDoc;
  const admin: Record<string, unknown> = { ...source };
  delete admin.password;
  delete admin.__v;
  return admin;
}

const adminLogin = async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const { email, password } = body;

  if (typeof email !== 'string' || !email || typeof password !== 'string' || !password) {
    res.status(400).send({ message: 'Email and password are required' });
    return;
  }

  try {
    const getAdmin = await Admin.findOne({ email: email.trim().toLowerCase() });
    if (!getAdmin) {
      res.status(400).send({ message: 'Admin not found' });
      return;
    }

    if (!getAdmin.isActive) {
      res.status(403).send({ message: 'Admin account is inactive' });
      return;
    }

    const isPasswordValid = await bcrypt.compare(password, getAdmin.password);
    if (!isPasswordValid) {
      res.status(400).send({ message: 'Invalid password' });
      return;
    }

    const token = jwt.sign(
      { adminId: getAdmin._id.toString(), email: getAdmin.email, role: getAdmin.role, userType: 'admin' },
      process.env.JWT_SECRET || 'secretkey',
      { expiresIn: '6h' },
    );

    getAdmin.lastLoginAt = new Date();
    await getAdmin.save();

    res.status(200).send({
      message: 'Login successful',
      token,
      admin: {
        adminId: getAdmin._id,
        userName: getAdmin.userName,
        email: getAdmin.email,
        role: getAdmin.role,
        userType: 'admin',
      },
    });
  } catch (error) {
    console.error('Error during admin login:', error);
    res.status(500).send({ message: 'Internal server error' });
  }
};

const adminDetails = async (req: Request, res: Response): Promise<void> => {
  if (!req.admin) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  try {
    const details = await Admin.findById(req.admin.adminId).select('-password -__v');
    if (!details) {
      res.status(400).send({ message: 'Admin not found' });
      return;
    }

    if (!details.isActive) {
      res.status(403).send({ message: 'Admin account is inactive' });
      return;
    }

    res.status(200).send({ message: 'Admin details fetched successfully!', admin: details });
  } catch (error) {
    console.error('Error fetching admin details:', error);
    res.status(500).send({ message: 'Internal server error' });
  }
};

const adminLogout = async (_req: Request, res: Response): Promise<void> => {
  res.status(200).json({
    success: true,
    message: 'Logout successful',
  });
};

const updateAdminProfile = async (req: Request, res: Response): Promise<void> => {
  if (!req.admin) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const { userName, email } = body;
  const updates: Partial<Pick<IAdmin, 'userName' | 'email'>> = {};

  if (userName !== undefined) {
    if (typeof userName !== 'string' || !userName.trim() || userName.trim().length > 100) {
      res.status(400).json({ message: 'userName must be between 1 and 100 characters' });
      return;
    }
    updates.userName = userName.trim();
  }

  if (email !== undefined) {
    if (typeof email !== 'string' || !isEmail(email.trim())) {
      res.status(400).json({ message: 'Provide a valid email address' });
      return;
    }
    updates.email = email.trim().toLowerCase();
  }

  if (!Object.keys(updates).length) {
    res.status(400).json({ message: 'Provide userName or email to update' });
    return;
  }

  try {
    const updatedAdmin = await Admin.findByIdAndUpdate(
      req.admin.adminId,
      { $set: updates },
      { new: true, runValidators: true },
    ).select('-password -__v');

    if (!updatedAdmin) {
      res.status(404).json({ message: 'Admin not found' });
      return;
    }

    res.status(200).json({
      message: 'Admin profile updated successfully',
      admin: updatedAdmin,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({ message: 'Email is already in use' });
      return;
    }
    console.error('Error updating admin profile:', error);
    res.status(500).json({ message: 'Failed to update admin profile' });
  }
};

const changeAdminPassword = async (req: Request, res: Response): Promise<void> => {
  if (!req.admin) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const { currentPassword, newPassword } = body;

  if (typeof currentPassword !== 'string' || !currentPassword
    || typeof newPassword !== 'string' || !newPassword) {
    res.status(400).json({ message: 'Current password and new password are required' });
    return;
  }

  if (newPassword.length < 6) {
    res.status(400).json({ message: 'New password must be at least 6 characters' });
    return;
  }

  try {
    const currentAdmin = await Admin.findById(req.admin.adminId);
    if (!currentAdmin) {
      res.status(404).json({ message: 'Admin not found' });
      return;
    }

    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, currentAdmin.password);
    if (!isCurrentPasswordValid) {
      res.status(400).json({ message: 'Current password is incorrect' });
      return;
    }

    if (await bcrypt.compare(newPassword, currentAdmin.password)) {
      res.status(400).json({ message: 'New password must be different from the current password' });
      return;
    }

    currentAdmin.password = await bcrypt.hash(newPassword, 10);
    await currentAdmin.save();

    res.status(200).json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Error changing admin password:', error);
    res.status(500).json({ message: 'Failed to change password' });
  }
};

const createAdmin = async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const { userName, email, password } = body;
  const role = body.role === undefined ? 'admin' : body.role;

  if (typeof userName !== 'string' || !userName.trim()
    || typeof email !== 'string' || !email.trim()
    || typeof password !== 'string' || !password) {
    res.status(400).json({ message: 'userName, email and password are required' });
    return;
  }

  if (!isAdminRole(role)) {
    res.status(400).json({ message: 'role must be admin or superadmin' });
    return;
  }

  if (password.length < 6) {
    res.status(400).json({ message: 'Password must be at least 6 characters' });
    return;
  }

  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existingAdmin = await Admin.findOne({ email: normalizedEmail });
    if (existingAdmin) {
      res.status(400).json({ message: 'Admin already exists' });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newAdmin = await Admin.create({
      userName: userName.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role,
    });

    res.status(201).json({
      message: 'Admin created successfully',
      admin: toPlainAdmin(newAdmin),
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({ message: 'Email is already in use' });
      return;
    }
    console.error('Error creating admin:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const getAdmins = async (req: Request, res: Response): Promise<void> => {
  const pagination = parsePagination(req.query, res);
  if (!pagination) return;

  try {
    const filter: FilterQuery<IAdmin> = {};
    const search = queryString(req.query.search);
    const role = queryString(req.query.role);
    const isActive = queryString(req.query.isActive);

    if (search) {
      const pattern = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ userName: pattern }, { email: pattern }];
    }

    if (role) {
      if (!isAdminRole(role)) {
        res.status(400).json({ message: 'role must be admin or superadmin' });
        return;
      }
      filter.role = role;
    }

    if (isActive !== undefined) {
      if (isActive !== 'true' && isActive !== 'false') {
        res.status(400).json({ message: 'isActive must be true or false' });
        return;
      }
      filter.isActive = isActive === 'true';
    }

    const [admins, total] = await Promise.all([
      Admin.find(filter)
        .select('-password -__v')
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      Admin.countDocuments(filter),
    ]);

    res.status(200).json({
      status: 'success',
      message: total ? 'Admins fetched successfully' : 'No admins found',
      data: {
        total,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: Math.ceil(total / pagination.limit),
        admins,
      },
    });
  } catch (error) {
    console.error('Error fetching admins:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const getAdminById = async (req: Request, res: Response): Promise<void> => {
  const adminId = routeParam(req.params.id);
  if (!isValidObjectId(adminId)) {
    res.status(400).json({ message: 'Invalid admin ID' });
    return;
  }

  try {
    const admin = await Admin.findById(adminId).select('-password -__v');
    if (!admin) {
      res.status(404).json({ message: 'Admin not found' });
      return;
    }

    res.status(200).json({
      message: 'Admin details fetched successfully!',
      admin,
    });
  } catch (error) {
    console.error('Error fetching admin:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

async function countActiveSuperAdmins(excludeId?: Types.ObjectId | string): Promise<number> {
  const filter: FilterQuery<IAdmin> = { role: 'superadmin', isActive: true };
  if (excludeId) filter._id = { $ne: excludeId };
  return Admin.countDocuments(filter);
}

const updateAdmin = async (req: Request, res: Response): Promise<void> => {
  const adminId = routeParam(req.params.id);
  if (!isValidObjectId(adminId)) {
    res.status(400).json({ message: 'Invalid admin ID' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const { userName, email, role } = body;
  const updates: Partial<Pick<IAdmin, 'userName' | 'email' | 'role'>> = {};

  if (userName !== undefined) {
    if (typeof userName !== 'string' || !userName.trim()) {
      res.status(400).json({ message: 'userName must be a non-empty string' });
      return;
    }
    updates.userName = userName.trim();
  }

  if (email !== undefined) {
    if (typeof email !== 'string' || !isEmail(email.trim())) {
      res.status(400).json({ message: 'Provide a valid email address' });
      return;
    }
    updates.email = email.trim().toLowerCase();
  }

  if (role !== undefined) {
    if (!isAdminRole(role)) {
      res.status(400).json({ message: 'role must be admin or superadmin' });
      return;
    }
    updates.role = role;
  }

  if (!Object.keys(updates).length) {
    res.status(400).json({ message: 'Provide at least one field to update' });
    return;
  }

  try {
    const targetAdmin = await Admin.findById(adminId);
    if (!targetAdmin) {
      res.status(404).json({ message: 'Admin not found' });
      return;
    }

    if (updates.role && updates.role !== 'superadmin' && targetAdmin.role === 'superadmin') {
      const remaining = await countActiveSuperAdmins(targetAdmin._id);
      if (!remaining) {
        res.status(400).json({ message: 'Cannot demote the last active superadmin' });
        return;
      }
    }

    const updatedAdmin = await Admin.findByIdAndUpdate(
      adminId,
      { $set: updates },
      { new: true, runValidators: true },
    ).select('-password -__v');

    res.status(200).json({
      message: 'Admin updated successfully',
      admin: updatedAdmin,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({ message: 'Email is already in use' });
      return;
    }
    console.error('Error updating admin:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const updateAdminStatus = async (req: Request, res: Response): Promise<void> => {
  if (!req.admin) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  const adminId = routeParam(req.params.id);
  if (!isValidObjectId(adminId)) {
    res.status(400).json({ message: 'Invalid admin ID' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.isActive !== 'boolean') {
    res.status(400).json({ message: 'isActive must be a boolean' });
    return;
  }

  if (adminId === req.admin.adminId && body.isActive === false) {
    res.status(400).json({ message: 'You cannot deactivate your own account' });
    return;
  }

  try {
    const targetAdmin = await Admin.findById(adminId);
    if (!targetAdmin) {
      res.status(404).json({ message: 'Admin not found' });
      return;
    }

    if (body.isActive === false && targetAdmin.role === 'superadmin') {
      const remaining = await countActiveSuperAdmins(targetAdmin._id);
      if (!remaining) {
        res.status(400).json({ message: 'Cannot deactivate the last active superadmin' });
        return;
      }
    }

    targetAdmin.isActive = body.isActive;
    await targetAdmin.save();

    res.status(200).json({
      message: `Admin ${body.isActive ? 'activated' : 'deactivated'} successfully`,
      admin: toPlainAdmin(targetAdmin),
    });
  } catch (error) {
    console.error('Error updating admin status:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const resetAdminPassword = async (req: Request, res: Response): Promise<void> => {
  const adminId = routeParam(req.params.id);
  if (!isValidObjectId(adminId)) {
    res.status(400).json({ message: 'Invalid admin ID' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const { newPassword } = body;
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    res.status(400).json({ message: 'newPassword must be at least 6 characters' });
    return;
  }

  try {
    const targetAdmin = await Admin.findById(adminId);
    if (!targetAdmin) {
      res.status(404).json({ message: 'Admin not found' });
      return;
    }

    targetAdmin.password = await bcrypt.hash(newPassword, 10);
    await targetAdmin.save();

    res.status(200).json({ message: 'Admin password reset successfully' });
  } catch (error) {
    console.error('Error resetting admin password:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const deleteAdmin = async (req: Request, res: Response): Promise<void> => {
  if (!req.admin) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  const adminId = routeParam(req.params.id);
  if (!isValidObjectId(adminId)) {
    res.status(400).json({ message: 'Invalid admin ID' });
    return;
  }

  if (adminId === req.admin.adminId) {
    res.status(400).json({ message: 'You cannot delete your own account' });
    return;
  }

  try {
    const targetAdmin = await Admin.findById(adminId);
    if (!targetAdmin) {
      res.status(404).json({ message: 'Admin not found' });
      return;
    }

    if (targetAdmin.role === 'superadmin' && targetAdmin.isActive) {
      const remaining = await countActiveSuperAdmins(targetAdmin._id);
      if (!remaining) {
        res.status(400).json({ message: 'Cannot delete the last active superadmin' });
        return;
      }
    }

    await targetAdmin.deleteOne();

    res.status(200).json({ message: 'Admin deleted successfully' });
  } catch (error) {
    console.error('Error deleting admin:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export {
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
};

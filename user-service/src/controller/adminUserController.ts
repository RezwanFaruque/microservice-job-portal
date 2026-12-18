import bcrypt from 'bcrypt';
import type { Request, Response } from 'express';
import fs from 'fs/promises';
import type { FilterQuery } from 'mongoose';
import path from 'path';
import Resume from '../models/Resume';
import User, { type ICompany, type IUser } from '../models/User';
import { publishMessage, queueName } from '../rabbitmq';
import type { UserType } from '../types/auth';
import { errorText, isDuplicateKeyError, isValidationError, nodeErrorCode } from '../utils/errors';
import { escapeRegex, isValidObjectId, parsePagination, routeParam } from '../utils/query';
import { isEmail, isUserType, queryString } from '../utils/validate';

const resumeUploadDirectory = path.resolve(__dirname, '../../uploads/resumes');
const profilePictureDirectory = path.resolve(__dirname, '../../uploads/profile-pictures');

function toPlainUser(userDoc: object): Record<string, unknown> {
  const source = 'toObject' in userDoc && typeof (userDoc as { toObject?: unknown }).toObject === 'function'
    ? (userDoc as { toObject: () => object }).toObject()
    : userDoc;
  const data: Record<string, unknown> = { ...source };
  delete data.password;
  delete data.__v;
  data.isActive = data.isActive !== false;
  data.status = data.isActive ? 'active' : 'inactive';
  return data;
}

function publishUserSync(event: string, userDoc: {
  _id: unknown;
  userName: string;
  email: string;
  userType: UserType;
  company?: ICompany;
  jobCategory?: string[];
  skills?: string[];
  createdAt?: Date;
}): Promise<void> {
  return publishMessage(queueName, {
    event,
    data: {
      _id: userDoc._id,
      userName: userDoc.userName,
      email: userDoc.email,
      userType: userDoc.userType,
      company: userDoc.company,
      jobCategory: userDoc.jobCategory || [],
      skills: userDoc.skills || [],
      createdAt: userDoc.createdAt,
    },
  });
}

const getDashboardStats = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [
      totalUsers,
      jobSeekers,
      employers,
      inactiveUsers,
      recentUsers,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ userType: 'job_seeker' }),
      User.countDocuments({ userType: 'employer' }),
      User.countDocuments({ isActive: false }),
      User.find()
        .select('-password -__v')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
    ]);

    res.status(200).json({
      status: 'success',
      message: 'User dashboard stats fetched successfully',
      data: {
        totalUsers,
        jobSeekers,
        employers,
        activeUsers: totalUsers - inactiveUsers,
        inactiveUsers,
        recentUsers: recentUsers.map((user) => toPlainUser(user)),
      },
    });
  } catch (error) {
    console.error('Error fetching user dashboard stats:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const getUsers = async (req: Request, res: Response): Promise<void> => {
  const pagination = parsePagination(req.query, res);
  if (!pagination) return;

  try {
    const filter: FilterQuery<IUser> = {};
    const search = queryString(req.query.search);
    const userType = queryString(req.query.userType);
    const status = queryString(req.query.status);

    if (search) {
      const pattern = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [
        { userName: pattern },
        { email: pattern },
        { 'company.name': pattern },
      ];
    }

    if (userType) {
      if (!isUserType(userType)) {
        res.status(400).json({ message: 'userType must be job_seeker or employer' });
        return;
      }
      filter.userType = userType;
    }

    if (status) {
      if (status !== 'active' && status !== 'inactive') {
        res.status(400).json({ message: 'status must be active or inactive' });
        return;
      }
      if (status === 'inactive') {
        filter.isActive = false;
      } else {
        filter.$and = [
          ...(filter.$and || []),
          { $or: [{ isActive: true }, { isActive: { $exists: false } }] },
        ];
      }
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .select('-password -__v')
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    res.status(200).json({
      status: 'success',
      message: total ? 'Users fetched successfully' : 'No users found',
      data: {
        total,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: Math.ceil(total / pagination.limit),
        users: users.map((user) => toPlainUser(user)),
      },
    });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const getUserById = async (req: Request, res: Response): Promise<void> => {
  const userId = routeParam(req.params.id);
  if (!isValidObjectId(userId)) {
    res.status(400).json({ message: 'Invalid user ID' });
    return;
  }

  try {
    const foundUser = await User.findById(userId).select('-password -__v').lean();
    if (!foundUser) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    const resume = await Resume.findOne({ user: foundUser._id }).lean();

    res.status(200).json({
      message: 'User details fetched successfully!',
      user: {
        ...toPlainUser(foundUser),
        resume: resume || null,
      },
    });
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const createUser = async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const { userName, email, password, userType, company, jobCategory, skills, about } = body;

  if (typeof userName !== 'string' || !userName.trim()
    || typeof email !== 'string' || !email.trim()
    || typeof password !== 'string' || !password
    || userType === undefined || userType === null || userType === '') {
    res.status(400).json({ message: 'userName, email, password and userType are required' });
    return;
  }

  if (!isUserType(userType)) {
    res.status(400).json({ message: 'userType must be job_seeker or employer' });
    return;
  }

  if (password.length < 6) {
    res.status(400).json({ message: 'Password must be at least 6 characters' });
    return;
  }

  try {
    const existingUser = await User.findOne({ email: email.trim() });
    if (existingUser) {
      res.status(400).json({ message: 'User already exists' });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const payload: {
      userName: string;
      email: string;
      password: string;
      userType: UserType;
      company?: ICompany;
      jobCategory?: string[];
      skills?: string[];
      about?: string;
    } = {
      userName: userName.trim(),
      email: email.trim(),
      password: hashedPassword,
      userType,
    };

    if (userType === 'employer') payload.company = company as ICompany | undefined;
    if (Array.isArray(jobCategory)) payload.jobCategory = jobCategory as string[];
    if (Array.isArray(skills)) payload.skills = skills as string[];
    if (typeof about === 'string') payload.about = about.trim();

    const newUser = await User.create(payload);
    await publishUserSync('USER_REGISTERED', newUser);

    res.status(201).json({
      message: 'User created successfully',
      user: toPlainUser(newUser),
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({ message: 'Email is already in use' });
      return;
    }
    if (isValidationError(error) || errorText(error).includes('Company information')) {
      res.status(400).json({ message: errorText(error) });
      return;
    }
    console.error('Error creating user:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const updateUser = async (req: Request, res: Response): Promise<void> => {
  const userId = routeParam(req.params.id);
  if (!isValidObjectId(userId)) {
    res.status(400).json({ message: 'Invalid user ID' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const allowedFields = ['userName', 'email', 'userType', 'jobCategory', 'skills', 'about', 'company'];
  const supplied = allowedFields.filter((field) => Object.prototype.hasOwnProperty.call(body, field));
  if (!supplied.length) {
    res.status(400).json({ message: 'Provide at least one field to update' });
    return;
  }

  const updates: Partial<Pick<IUser, 'userName' | 'email' | 'userType' | 'jobCategory' | 'skills' | 'about'>> = {};

  if (body.userName !== undefined) {
    if (typeof body.userName !== 'string' || !body.userName.trim()) {
      res.status(400).json({ message: 'userName must be a non-empty string' });
      return;
    }
    updates.userName = body.userName.trim();
  }

  if (body.email !== undefined) {
    if (typeof body.email !== 'string' || !isEmail(body.email.trim())) {
      res.status(400).json({ message: 'Provide a valid email address' });
      return;
    }
    updates.email = body.email.trim().toLowerCase();
  }

  if (body.userType !== undefined) {
    if (!isUserType(body.userType)) {
      res.status(400).json({ message: 'userType must be job_seeker or employer' });
      return;
    }
    updates.userType = body.userType;
  }

  if (body.about !== undefined) {
    if (typeof body.about !== 'string' || body.about.length > 500) {
      res.status(400).json({ message: 'about must be a string of 500 characters or fewer' });
      return;
    }
    updates.about = body.about.trim();
  }

  for (const field of ['jobCategory', 'skills'] as const) {
    if (body[field] === undefined) continue;
    const values = body[field];
    if (!Array.isArray(values) || values.some((value) => typeof value !== 'string')) {
      res.status(400).json({ message: `${field} must be an array of strings` });
      return;
    }
    updates[field] = values.map((value: string) => value.trim()).filter(Boolean);
  }

  let companyUpdate: ICompany | undefined;
  if (body.company !== undefined) {
    if (!body.company || typeof body.company !== 'object' || Array.isArray(body.company)) {
      res.status(400).json({ message: 'company must be an object' });
      return;
    }
    companyUpdate = body.company as ICompany;
  }

  try {
    const existingUser = await User.findById(userId);
    if (!existingUser) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    if (companyUpdate) {
      const current = existingUser.company as (ICompany & { toObject?: () => ICompany }) | undefined;
      const plain = typeof current?.toObject === 'function' ? current.toObject() : { ...(current ?? {}) };
      existingUser.company = { ...plain, ...companyUpdate };
    }

    Object.assign(existingUser, updates);
    await existingUser.save();
    await publishUserSync('USER_UPDATED', existingUser);

    res.status(200).json({
      message: 'User updated successfully',
      user: toPlainUser(existingUser),
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({ message: 'Email is already in use' });
      return;
    }
    if (isValidationError(error) || errorText(error).includes('Company information')) {
      res.status(400).json({ message: errorText(error) });
      return;
    }
    console.error('Error updating user:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const updateUserStatus = async (req: Request, res: Response): Promise<void> => {
  const userId = routeParam(req.params.id);
  if (!isValidObjectId(userId)) {
    res.status(400).json({ message: 'Invalid user ID' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.isActive !== 'boolean') {
    res.status(400).json({ message: 'isActive must be a boolean' });
    return;
  }

  try {
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: { isActive: body.isActive } },
      { new: true, runValidators: true },
    ).select('-password -__v');

    if (!updatedUser) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    res.status(200).json({
      message: `User ${body.isActive ? 'activated' : 'deactivated'} successfully`,
      user: toPlainUser(updatedUser),
    });
  } catch (error) {
    console.error('Error updating user status:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const resetUserPassword = async (req: Request, res: Response): Promise<void> => {
  const userId = routeParam(req.params.id);
  if (!isValidObjectId(userId)) {
    res.status(400).json({ message: 'Invalid user ID' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const { newPassword } = body;
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    res.status(400).json({ message: 'newPassword must be at least 6 characters' });
    return;
  }

  try {
    const foundUser = await User.findById(userId);
    if (!foundUser) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    foundUser.password = await bcrypt.hash(newPassword, 10);
    await foundUser.save();

    res.status(200).json({ message: 'User password reset successfully' });
  } catch (error) {
    console.error('Error resetting user password:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const deleteUser = async (req: Request, res: Response): Promise<void> => {
  const userId = routeParam(req.params.id);
  if (!isValidObjectId(userId)) {
    res.status(400).json({ message: 'Invalid user ID' });
    return;
  }

  try {
    const foundUser = await User.findById(userId);
    if (!foundUser) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    const resume = await Resume.findOne({ user: foundUser._id });
    if (resume) {
      const storageName = resume.file?.storageName;
      await resume.deleteOne();
      if (storageName && path.basename(storageName) === storageName) {
        try {
          await fs.unlink(path.join(resumeUploadDirectory, storageName));
        } catch (error) {
          if (nodeErrorCode(error) !== 'ENOENT') {
            console.error('Failed to remove deleted user resume file:', error);
          }
        }
      }
    }

    if (foundUser.profilePicture?.startsWith('/uploads/profile-pictures/')) {
      const storageName = foundUser.profilePicture.slice('/uploads/profile-pictures/'.length);
      if (storageName && path.basename(storageName) === storageName) {
        try {
          await fs.unlink(path.join(profilePictureDirectory, storageName));
        } catch (error) {
          if (nodeErrorCode(error) !== 'ENOENT') {
            console.error('Failed to remove deleted user profile picture:', error);
          }
        }
      }
    }

    await foundUser.deleteOne();

    res.status(200).json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const getUserResume = async (req: Request, res: Response): Promise<void> => {
  const userId = routeParam(req.params.id);
  if (!isValidObjectId(userId)) {
    res.status(400).json({ message: 'Invalid user ID' });
    return;
  }

  try {
    const foundUser = await User.findById(userId).select('_id userType');
    if (!foundUser) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    const resume = await Resume.findOne({ user: foundUser._id }).lean();
    if (!resume) {
      res.status(404).json({ message: 'Resume not found' });
      return;
    }

    res.status(200).json({
      message: 'Resume fetched successfully',
      resume,
    });
  } catch (error) {
    console.error('Error fetching user resume:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

const downloadUserResume = async (req: Request, res: Response): Promise<void> => {
  const userId = routeParam(req.params.id);
  if (!isValidObjectId(userId)) {
    res.status(400).json({ message: 'Invalid user ID' });
    return;
  }

  try {
    const resume = await Resume.findOne({ user: userId }).lean();
    if (!resume) {
      res.status(404).json({ message: 'Resume not found' });
      return;
    }

    const { storageName, originalName } = resume.file;
    if (!storageName || path.basename(storageName) !== storageName) {
      res.status(500).json({ message: 'Resume file reference is invalid' });
      return;
    }

    const filePath = path.join(resumeUploadDirectory, storageName);
    try {
      await fs.access(filePath);
    } catch (error) {
      if (nodeErrorCode(error) === 'ENOENT') {
        res.status(404).json({ message: 'Resume file not found' });
        return;
      }
      throw error;
    }

    res.download(filePath, path.basename((originalName || 'resume').replace(/\\/g, '/')), (error) => {
      if (error) {
        console.error('Error downloading user resume:', error);
        if (!res.headersSent) {
          res.status(500).json({ message: 'Failed to download resume' });
        }
      }
    });
  } catch (error) {
    console.error('Error preparing user resume download:', error);
    res.status(500).json({ message: 'Failed to download resume' });
  }
};

export {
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
};

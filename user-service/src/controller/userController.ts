import bcrypt from 'bcrypt';
import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import jwt from 'jsonwebtoken';
import path from 'path';
import Resume from '../models/Resume';
import User, { type ICompany } from '../models/User';
import { publishMessage, queueName } from '../rabbitmq';
import { errorText, isDuplicateKeyError, isValidationError, nodeErrorCode } from '../utils/errors';
import { isEmail, isUserType } from '../utils/validate';

const resumeUploadDirectory = path.resolve(__dirname, '../../uploads/resumes');
const profilePictureDirectory = path.resolve(__dirname, '../../uploads/profile-pictures');

interface ResumeSectionInput {
  key: string;
  title: string;
  content: unknown;
  order?: number;
}

const isValidResumeSections = (sections: unknown): sections is ResumeSectionInput[] => (
  Array.isArray(sections)
  && !sections.some((section) => {
    if (!section || typeof section !== 'object' || Array.isArray(section)) return true;
    const item = section as Record<string, unknown>;
    return typeof item.key !== 'string'
      || !item.key.trim()
      || typeof item.title !== 'string'
      || !item.title.trim()
      || !Object.prototype.hasOwnProperty.call(item, 'content')
      || item.content === null
      || (item.order !== undefined
        && (typeof item.order !== 'number' || !Number.isFinite(item.order)));
  })
);

const isSupportedImage = (file: Express.Multer.File): boolean => {
  const { buffer, mimetype } = file;
  const isJpeg = mimetype === 'image/jpeg'
    && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = mimetype === 'image/png'
    && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp = mimetype === 'image/webp'
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP';
  return isJpeg || isPng || isWebp;
};

const registerUser = async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const { userName, email, password, userType, company } = body;

  if (typeof userName !== 'string' || !userName
    || typeof email !== 'string' || !email
    || typeof password !== 'string' || !password
    || !isUserType(userType)) {
    res.status(400).send({ message: 'userName, email, password and userType are required' });
    return;
  }

  try {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res.status(400).send({ message: 'User already exists' });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = userType === 'job_seeker'
      ? await User.create({ userName, email, password: hashedPassword, userType })
      : await User.create({
        userName,
        email,
        password: hashedPassword,
        userType,
        company: company as ICompany | undefined,
      });

    await publishMessage(queueName, { event: 'USER_REGISTERED', data: newUser });
    res.status(201).send({ message: 'User registered successfully', data: newUser });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(400).send({ message: 'User already exists' });
      return;
    }
    if (isValidationError(error) || errorText(error).includes('Company information')) {
      res.status(400).send({ message: errorText(error) });
      return;
    }
    console.error('Error registering user:', error);
    res.status(500).send({ message: 'Internal server error' });
  }
};

const userLogin = async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const { email, password } = body;

  if (typeof email !== 'string' || !email || typeof password !== 'string' || !password) {
    res.status(400).send({ message: 'Email and password are required' });
    return;
  }

  try {
    const foundUser = await User.findOne({ email });
    if (!foundUser) {
      res.status(400).send({ message: 'User not found' });
      return;
    }

    if (foundUser.isActive === false) {
      res.status(403).send({ message: 'Account is inactive' });
      return;
    }

    const isPasswordValid = await bcrypt.compare(password, foundUser.password);
    if (!isPasswordValid) {
      res.status(400).send({ message: 'Invalid password' });
      return;
    }

    const token = jwt.sign(
      { userId: foundUser._id.toString(), email: foundUser.email, userType: foundUser.userType },
      process.env.JWT_SECRET || 'secretkey',
      { expiresIn: '6h' },
    );

    res.status(200).send({
      message: 'Login successful',
      token,
      user: { userId: foundUser._id, email: foundUser.email, userType: foundUser.userType },
    });
  } catch (error) {
    console.error('Error during user login:', error);
    res.status(500).send({ message: 'Internal server error' });
  }
};

const changePassword = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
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

  try {
    const currentUser = await User.findById(req.user.userId);
    if (!currentUser) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, currentUser.password);
    if (!isCurrentPasswordValid) {
      res.status(400).json({ message: 'Current password is incorrect' });
      return;
    }

    if (await bcrypt.compare(newPassword, currentUser.password)) {
      res.status(400).json({ message: 'New password must be different from the current password' });
      return;
    }

    currentUser.password = await bcrypt.hash(newPassword, 10);
    await currentUser.save();

    res.status(200).json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Error changing password:', error);
    res.status(500).json({ message: 'Failed to change password' });
  }
};

const userDetails = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  try {
    const details = await User.findById(req.user.userId).select('-password -__v');
    if (!details) {
      res.status(400).send({ message: 'User not found' });
      return;
    }

    res.status(200).send({ message: 'User details fetched successfully!', user: details });
  } catch (error) {
    console.error('Error during user login:', error);
    res.status(500).send({ message: 'Internal server error' });
  }
};

const updateProfile = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const allowedFields = new Set(['userName', 'email', 'jobCategory', 'skills', 'about', 'company']);
  const suppliedFields = Object.keys(body);
  const unsupportedFields = suppliedFields.filter((field) => !allowedFields.has(field));

  if (unsupportedFields.length) {
    res.status(400).json({
      message: `Unsupported profile fields: ${unsupportedFields.join(', ')}`,
    });
    return;
  }

  if (!suppliedFields.length && !req.file) {
    res.status(400).json({ message: 'Provide at least one profile field to update' });
    return;
  }

  const updates: Record<string, string | string[]> = {};
  for (const field of ['userName', 'email', 'about'] as const) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    if (typeof body[field] !== 'string') {
      res.status(400).json({ message: `${field} must be a string` });
      return;
    }

    const value = body[field].trim();
    const maxLength = field === 'about' ? 500 : 100;
    if (!value || value.length > maxLength) {
      res.status(400).json({
        message: `${field} must be between 1 and ${maxLength} characters`,
      });
      return;
    }
    updates[field] = field === 'email' ? value.toLowerCase() : value;
  }

  if (typeof updates.email === 'string' && !isEmail(updates.email)) {
    res.status(400).json({ message: 'Provide a valid email address' });
    return;
  }

  for (const field of ['jobCategory', 'skills'] as const) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    let values: unknown = body[field];
    if (typeof values === 'string') {
      try {
        values = JSON.parse(values) as unknown;
      } catch {
        res.status(400).json({ message: `${field} must be a JSON array` });
        return;
      }
    }
    if (!Array.isArray(values) || values.length > 50
      || values.some((value) => typeof value !== 'string'
        || !value.trim() || value.trim().length > 100)) {
      res.status(400).json({
        message: `${field} must be an array of up to 50 non-empty strings, each 100 characters or fewer`,
      });
      return;
    }
    updates[field] = [...new Set(values.map((value: string) => value.trim()))];
  }

  if (Object.prototype.hasOwnProperty.call(body, 'company')) {
    let company: unknown = body.company;
    if (typeof company === 'string') {
      try {
        company = JSON.parse(company) as unknown;
      } catch {
        res.status(400).json({ message: 'company must be a JSON object' });
        return;
      }
    }
    const companyFields = new Set(['name', 'location', 'website', 'description', 'industry']);
    if (!company || typeof company !== 'object' || Array.isArray(company)) {
      res.status(400).json({ message: 'company must be an object' });
      return;
    }

    const companyRecord = company as Record<string, unknown>;
    for (const [field, value] of Object.entries(companyRecord)) {
      if (!companyFields.has(field)) {
        res.status(400).json({ message: `Unsupported company field: ${field}` });
        return;
      }
      if (typeof value !== 'string' || value.length > 5000) {
        res.status(400).json({
          message: `company.${field} must be a string of 5000 characters or fewer`,
        });
        return;
      }
      updates[`company.${field}`] = value.trim();
    }

    if (!Object.keys(companyRecord).length) {
      res.status(400).json({ message: 'Provide at least one company field to update' });
      return;
    }
  }

  if (req.file && !isSupportedImage(req.file)) {
    res.status(400).json({ message: 'Profile picture contents are not a valid JPG, PNG, or WebP image' });
    return;
  }

  let newProfilePictureFile: string | null = null;
  try {
    let previousProfilePicture: string | undefined;
    if (req.file) {
      const currentUser = await User.findById(req.user.userId).select('profilePicture');
      if (!currentUser) {
        res.status(404).json({ message: 'User not found' });
        return;
      }

      const extension = path.extname(req.file.originalname).toLowerCase();
      const storageName = `${randomUUID()}${extension}`;
      newProfilePictureFile = path.join(profilePictureDirectory, storageName);
      await fs.mkdir(profilePictureDirectory, { recursive: true });
      await fs.writeFile(newProfilePictureFile, req.file.buffer, { flag: 'wx' });
      updates.profilePicture = `/uploads/profile-pictures/${storageName}`;
      previousProfilePicture = currentUser.profilePicture;
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user.userId,
      { $set: updates },
      { new: true, runValidators: true },
    ).select('-password -__v');

    if (!updatedUser) {
      if (newProfilePictureFile) {
        await fs.unlink(newProfilePictureFile);
        newProfilePictureFile = null;
      }
      res.status(404).json({ message: 'User not found' });
      return;
    }

    newProfilePictureFile = null;
    await publishMessage(queueName, {
      event: 'USER_UPDATED',
      data: {
        _id: updatedUser._id,
        userName: updatedUser.userName,
        email: updatedUser.email,
        userType: updatedUser.userType,
        company: updatedUser.company,
        jobCategory: updatedUser.jobCategory || [],
        skills: updatedUser.skills || [],
        createdAt: updatedUser.createdAt,
      },
    });

    if (previousProfilePicture?.startsWith('/uploads/profile-pictures/')) {
      const previousStorageName = previousProfilePicture.slice('/uploads/profile-pictures/'.length);
      if (previousStorageName && path.basename(previousStorageName) === previousStorageName) {
        try {
          await fs.unlink(path.join(profilePictureDirectory, previousStorageName));
        } catch (error) {
          if (nodeErrorCode(error) !== 'ENOENT') {
            console.error('Failed to remove replaced profile picture:', error);
          }
        }
      }
    }

    res.status(200).json({
      message: 'Profile updated successfully',
      user: updatedUser,
    });
  } catch (error) {
    if (newProfilePictureFile) {
      try {
        await fs.unlink(newProfilePictureFile);
      } catch (cleanupError) {
        if (nodeErrorCode(cleanupError) !== 'ENOENT') {
          console.error('Failed to clean up incomplete profile picture upload:', cleanupError);
        }
      }
    }

    if (isDuplicateKeyError(error)) {
      res.status(409).json({ message: 'Email is already in use' });
      return;
    }
    if (isValidationError(error)) {
      res.status(400).json({ message: errorText(error) });
      return;
    }

    console.error('Error updating user profile:', error);
    res.status(500).json({ message: 'Failed to update profile' });
  }
};

const uploadResume = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  if (!req.file) {
    res.status(400).json({ message: 'Resume file is required' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  let sections: ResumeSectionInput[] = [];
  if (body.sections !== undefined) {
    let parsed: unknown;
    try {
      parsed = typeof body.sections === 'string' ? JSON.parse(body.sections) as unknown : body.sections;
    } catch {
      res.status(400).json({ message: 'Sections must be valid JSON' });
      return;
    }

    if (!isValidResumeSections(parsed)) {
      res.status(400).json({
        message: 'Sections need a key, title, non-null content, and an optional numeric order',
      });
      return;
    }
    sections = parsed;
  }

  const extension = path.extname(req.file.originalname).toLowerCase();
  const storageName = `${randomUUID()}${extension}`;
  const filePath = path.join(resumeUploadDirectory, storageName);

  try {
    const existingResume = await Resume.findOne({ user: req.user.userId })
      .select('file.storageName')
      .lean();
    const previousStorageName = existingResume?.file?.storageName;

    await fs.mkdir(resumeUploadDirectory, { recursive: true });
    await fs.writeFile(filePath, req.file.buffer, { flag: 'wx' });

    const resume = await Resume.findOneAndUpdate(
      { user: req.user.userId },
      {
        user: req.user.userId,
        file: {
          originalName: path.basename(req.file.originalname.replace(/\\/g, '/')),
          storageName,
          mimeType: req.file.mimetype,
          size: req.file.size,
        },
        sections,
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );

    if (previousStorageName && path.basename(previousStorageName) === previousStorageName) {
      const previousFilePath = path.join(resumeUploadDirectory, previousStorageName);
      try {
        await fs.unlink(previousFilePath);
      } catch (error) {
        if (nodeErrorCode(error) !== 'ENOENT') {
          console.error('Failed to remove replaced resume file:', error);
        }
      }
    }

    res.status(existingResume ? 200 : 201).json({
      message: 'Resume uploaded successfully',
      resume,
    });
  } catch (error) {
    try {
      await fs.unlink(filePath);
    } catch (cleanupError) {
      if (nodeErrorCode(cleanupError) !== 'ENOENT') {
        console.error('Failed to clean up incomplete resume upload:', cleanupError);
      }
    }

    console.error('Error uploading resume:', error);
    res.status(500).json({ message: 'Failed to upload resume' });
  }
};

const getResume = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  try {
    const resume = await Resume.findOne({ user: req.user.userId }).lean();
    if (!resume) {
      res.status(404).json({ message: 'Resume not found' });
      return;
    }

    res.status(200).json({ resume });
  } catch (error) {
    console.error('Error fetching resume:', error);
    res.status(500).json({ message: 'Failed to fetch resume' });
  }
};

const downloadResume = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  try {
    const resume = await Resume.findOne({ user: req.user.userId }).lean();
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

    res.download(filePath, path.basename(originalName.replace(/\\/g, '/')), (error) => {
      if (error) {
        console.error('Error downloading resume:', error);
        if (!res.headersSent) {
          res.status(500).json({ message: 'Failed to download resume' });
        }
      }
    });
  } catch (error) {
    console.error('Error preparing resume download:', error);
    res.status(500).json({ message: 'Failed to download resume' });
  }
};

const updateResumeSections = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  if (!isValidResumeSections(body.sections)) {
    res.status(400).json({
      message: 'Sections must be an array of objects with key, title, non-null content, and optional numeric order',
    });
    return;
  }

  try {
    const resume = await Resume.findOneAndUpdate(
      { user: req.user.userId },
      { $set: { sections: body.sections } },
      { new: true, runValidators: true },
    );
    if (!resume) {
      res.status(404).json({ message: 'Resume not found' });
      return;
    }

    res.status(200).json({ message: 'Resume sections updated successfully', resume });
  } catch (error) {
    console.error('Error updating resume sections:', error);
    res.status(500).json({ message: 'Failed to update resume sections' });
  }
};

const deleteResume = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  try {
    const resume = await Resume.findOne({ user: req.user.userId });
    if (!resume) {
      res.status(404).json({ message: 'Resume not found' });
      return;
    }

    await resume.deleteOne();

    const storageName = resume.file.storageName;
    if (storageName && path.basename(storageName) === storageName) {
      try {
        await fs.unlink(path.join(resumeUploadDirectory, storageName));
      } catch (error) {
        if (nodeErrorCode(error) !== 'ENOENT') {
          console.error('Failed to remove deleted resume file:', error);
          res.status(500).json({
            message: 'Resume record was deleted, but its file could not be removed',
          });
          return;
        }
      }
    }

    res.status(200).json({ message: 'Resume deleted successfully' });
  } catch (error) {
    console.error('Error deleting resume:', error);
    res.status(500).json({ message: 'Failed to delete resume' });
  }
};

export {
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
};

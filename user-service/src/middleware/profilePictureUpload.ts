import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';

const imageTypes = new Map<string, string>([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (imageTypes.get(extension) === file.mimetype) {
      callback(null, true);
      return;
    }

    callback(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
  },
});

const uploadMessages: Record<string, string> = {
  LIMIT_FILE_SIZE: 'Profile picture must be 5MB or smaller',
  LIMIT_FILE_COUNT: 'Only one profile picture can be uploaded',
  LIMIT_UNEXPECTED_FILE: 'Upload one JPG, PNG, or WebP image using the "profilePicture" field',
};

const handleProfilePictureUploadError = (error: unknown, _req: Request, res: Response, next: NextFunction): void => {
  if (!(error instanceof multer.MulterError)) {
    next(error);
    return;
  }

  res.status(400).json({
    message: uploadMessages[error.code] || 'Profile picture upload failed',
  });
};

const uploadProfilePicture = upload.single('profilePicture');

export {
  uploadProfilePicture,
  handleProfilePictureUploadError,
};

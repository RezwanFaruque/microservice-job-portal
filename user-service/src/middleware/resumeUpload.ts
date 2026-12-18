import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';

const allowedMimeTypes = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const allowedExtensions = new Set(['.pdf', '.doc', '.docx']);

    if (allowedExtensions.has(extension) && allowedMimeTypes.has(file.mimetype)) {
      callback(null, true);
      return;
    }

    callback(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
  },
});

const uploadMessages: Record<string, string> = {
  LIMIT_FILE_SIZE: 'Resume file must be 5MB or smaller',
  LIMIT_FILE_COUNT: 'Only one resume file can be uploaded',
  LIMIT_UNEXPECTED_FILE: 'Upload one PDF or Word document using the "resume" field',
};

const handleResumeUploadError = (error: unknown, _req: Request, res: Response, next: NextFunction): void => {
  if (!(error instanceof multer.MulterError)) {
    next(error);
    return;
  }

  res.status(400).json({
    message: uploadMessages[error.code] || 'Resume upload failed',
  });
};

const requireJobSeeker = (req: Request, res: Response, next: NextFunction): void => {
  if (req.user?.userType !== 'job_seeker') {
    res.status(403).json({ message: 'Only job seekers can upload resumes' });
    return;
  }

  next();
};

const uploadResume = upload.single('resume');

export {
  uploadResume,
  handleResumeUploadError,
  requireJobSeeker,
};

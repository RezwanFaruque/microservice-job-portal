import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/User';
import type { UserTokenPayload } from '../types/auth';

function isUserToken(value: unknown): value is UserTokenPayload {
  if (!value || typeof value !== 'object') return false;
  const token = value as Record<string, unknown>;
  return typeof token.userId === 'string'
    && typeof token.email === 'string'
    && (token.userType === 'job_seeker' || token.userType === 'employer');
}

const authMiddleware = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ message: 'Unauthorized: No token provided' });
      return;
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      res.status(401).json({ message: 'Unauthorized: No token provided' });
      return;
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secretkey');

    if (typeof decoded === 'object' && decoded.userType === 'admin') {
      res.status(403).json({ message: 'Forbidden: User access required' });
      return;
    }

    if (!isUserToken(decoded)) {
      res.status(401).json({ message: 'Unauthorized: Invalid token' });
      return;
    }

    const account = await User.findById(decoded.userId).select('isActive');
    if (!account) {
      res.status(401).json({ message: 'Unauthorized: User not found' });
      return;
    }

    if (account.isActive === false) {
      res.status(403).json({ message: 'Account is inactive' });
      return;
    }

    req.user = {
      userId: decoded.userId,
      email: decoded.email,
      userType: decoded.userType,
    };

    next();
  } catch {
    res.status(401).json({ message: 'Unauthorized: Invalid token' });
  }
};

export default authMiddleware;

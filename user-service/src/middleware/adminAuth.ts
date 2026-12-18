import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import Admin from '../models/Admin';
import type { AdminTokenPayload } from '../types/auth';

function isAdminToken(value: unknown): value is AdminTokenPayload {
  if (!value || typeof value !== 'object') return false;
  const token = value as Record<string, unknown>;
  return token.userType === 'admin'
    && typeof token.adminId === 'string'
    && typeof token.email === 'string'
    && (token.role === 'admin' || token.role === 'superadmin');
}

const adminAuthMiddleware = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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

    if (!isAdminToken(decoded)) {
      res.status(403).json({ message: 'Forbidden: Admin access required' });
      return;
    }

    const admin = await Admin.findById(decoded.adminId).select('isActive role');
    if (!admin) {
      res.status(401).json({ message: 'Unauthorized: Admin not found' });
      return;
    }

    if (!admin.isActive) {
      res.status(403).json({ message: 'Admin account is inactive' });
      return;
    }

    req.admin = {
      adminId: decoded.adminId,
      email: decoded.email,
      role: admin.role,
      userType: 'admin',
    };

    next();
  } catch {
    res.status(401).json({ message: 'Unauthorized: Invalid token' });
  }
};

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.admin?.role !== 'superadmin') {
    res.status(403).json({ message: 'Forbidden: Superadmin access required' });
    return;
  }
  next();
}

export default adminAuthMiddleware;

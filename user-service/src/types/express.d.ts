import type { AdminTokenPayload, UserTokenPayload } from './auth';

declare global {
  namespace Express {
    interface Request {
      user?: UserTokenPayload;
      admin?: AdminTokenPayload;
    }
  }
}

export {};

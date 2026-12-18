export type UserType = 'job_seeker' | 'employer';
export type AdminRole = 'admin' | 'superadmin';

export interface UserTokenPayload {
  userId: string;
  email: string;
  userType: UserType;
}

export interface AdminTokenPayload {
  adminId: string;
  email: string;
  role: AdminRole;
  userType: 'admin';
}

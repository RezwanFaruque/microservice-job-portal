import mongoose, { Schema } from 'mongoose';
import type { UserType } from '../types/auth';

export interface ICompany {
  name?: string;
  location?: string;
  website?: string;
  description?: string;
  industry?: string;
}

export interface IUser {
  userName: string;
  email: string;
  password: string;
  createdAt: Date;
  userType: UserType;
  isActive: boolean;
  jobCategory: string[];
  skills: string[];
  about?: string;
  profilePicture?: string;
  company?: ICompany;
}

const userSchema = new Schema<IUser>({
  userName: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
  userType: { type: String, enum: ['job_seeker', 'employer'], required: true },
  isActive: { type: Boolean, default: true },
  jobCategory: [{ type: String, trim: true }],
  skills: [{ type: String, trim: true }],
  about: { type: String, trim: true, maxlength: 500 },
  profilePicture: { type: String },
  company: {
    name: { type: String },
    location: { type: String },
    website: { type: String },
    description: { type: String },
    industry: { type: String },
  },
});

userSchema.pre('save', function (next) {
  if (this.userType === 'employer' && !this.company?.name) {
    next(new Error('Company information is required for employers'));
    return;
  }
  next();
});

export default mongoose.model<IUser>('User', userSchema);

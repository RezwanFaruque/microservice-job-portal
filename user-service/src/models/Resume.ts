import mongoose, { Schema, Types } from 'mongoose';

export interface IResumeSection {
  key: string;
  title: string;
  content: unknown;
  order: number;
}

export interface IResumeFile {
  originalName: string;
  storageName: string;
  mimeType: string;
  size: number;
}

export interface IResume {
  user: Types.ObjectId;
  file: IResumeFile;
  sections: IResumeSection[];
  createdAt: Date;
  updatedAt: Date;
}

const resumeSectionSchema = new Schema<IResumeSection>({
  key: { type: String, required: true, trim: true },
  title: { type: String, required: true, trim: true },
  content: { type: Schema.Types.Mixed, required: true },
  order: { type: Number, default: 0 },
});

const resumeSchema = new Schema<IResume>({
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
  },
  file: {
    originalName: { type: String, required: true },
    storageName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
  },
  sections: {
    type: [resumeSectionSchema],
    default: [],
  },
}, { timestamps: true });

export default mongoose.model<IResume>('Resume', resumeSchema);

import type { NextFunction, Request, Response } from 'express';
import path from 'path';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { connectQueue } from './rabbitmq';
import routes from './routes';
import adminRoutes from './adminRoutes';
import seedAdmin from './utils/seedAdmin';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

mongoose.connect(process.env.MONGO_URI ?? '').then(async () => {
  console.log('Connected to MongoDB');
  await seedAdmin();
}).catch((err: unknown) => {
  console.error('Failed to connect to MongoDB', err);
});

app.use(cors({
  origin: 'http://localhost:3000',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use('/uploads/profile-pictures', express.static(path.resolve(__dirname, '../uploads/profile-pictures')));

connectQueue();

app.use('/api/users', routes);
app.use('/api/admin', adminRoutes);
app.use('/', (_req, res) => {
  res.send('User Service is running');
});

app.use((error: { type?: string }, _req: Request, res: Response, next: NextFunction) => {
  if (error?.type === 'entity.too.large') {
    res.status(413).json({
      message: 'Request body is too large. Keep profile data in JSON and upload resumes through POST /api/users/resume.',
    });
    return;
  }

  next(error);
});

app.listen(PORT, () => {
  console.log(`User service running on port ${PORT}`);
});

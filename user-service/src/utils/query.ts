import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { queryString } from './validate';

export interface Pagination {
  page: number;
  limit: number;
  skip: number;
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parsePagination(query: Request['query'], res: Response): Pagination | null {
  const page = Number(queryString(query.page) || 1);
  const limit = Number(queryString(query.limit) || 10);

  if (!Number.isInteger(page) || page < 1
    || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    res.status(400).json({
      success: false,
      message: 'Page must be a positive integer and limit must be between 1 and 100',
    });
    return null;
  }

  return { page, limit, skip: (page - 1) * limit };
}

export function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id);
}

export function routeParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

import { Response } from 'express';
import { HttpError } from './httpError';

// C-05 search and pagination quotas (MC-TSP-05 statements 4 and 5, TM-05-02).
export const MAX_SEARCH_LENGTH = 100;
export const MAX_PAGE_LIMIT = 50;
export const DEFAULT_PAGE_LIMIT = 50;

export const escapeRegex = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Returns an escaped search literal or undefined when blank.
// Rejects non-string values (e.g. query operators) and strings over 100 characters.
export const parseSearchTerm = (value: unknown): string | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Search text must be a plain string.');
  }
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MAX_SEARCH_LENGTH) {
    throw new HttpError(400, `Search text must be at most ${MAX_SEARCH_LENGTH} characters.`);
  }
  return escapeRegex(trimmed);
};

export const applyRegexSearch = (
  filter: Record<string, unknown>,
  field: string,
  rawValue: unknown
): void => {
  const safe = parseSearchTerm(rawValue);
  if (safe) filter[field] = { $regex: safe, $options: 'i' };
};

export const handleQueryError = (res: Response, error: unknown): boolean => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message });
    return true;
  }
  return false;
};

export interface Pagination {
  page: number;
  limit: number;
  skip: number;
}

const toPositiveInt = (value: unknown, fallback: number): number => {
  if (typeof value !== 'string' && typeof value !== 'number') return fallback;
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
};

// Always enforces 1 <= page and 1 <= limit <= 50.
export const parsePagination = (
  query: Record<string, unknown>,
  defaultLimit = DEFAULT_PAGE_LIMIT
): Pagination => {
  const safeDefault = Math.min(Math.max(1, defaultLimit), MAX_PAGE_LIMIT);
  const page = toPositiveInt(query.page, 1);
  const requestedLimit = toPositiveInt(query.limit, safeDefault);
  const limit = Math.min(requestedLimit, MAX_PAGE_LIMIT);
  return { page, limit, skip: (page - 1) * limit };
};

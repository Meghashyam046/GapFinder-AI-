import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  readonly status: number;
  readonly errorCode?: string;

  constructor(status: number, message: string, errorCode?: string) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
  }
}

export function parsePositiveId(raw: string | string[] | undefined, label = 'ID'): number {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new HttpError(422, `Invalid ${label}.`);
  }
  return value;
}

export function parseOptionalPositiveId(raw: unknown, label = 'ID'): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new HttpError(422, `Invalid ${label}.`);
  }
  return value;
}

export function asyncRoute(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function sortDescByIso<T>(items: T[], selector: (item: T) => string | null): T[] {
  return [...items].sort((a, b) => (selector(b) ?? '').localeCompare(selector(a) ?? ''));
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      detail: err.message,
      ...(err.errorCode ? { error_code: err.errorCode } : {}),
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Unexpected server error.';
  res.status(500).json({ detail: message });
}

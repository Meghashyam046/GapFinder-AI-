import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getStore, type StoredUser } from './store.ts';

const ACCESS_SECRET =
  process.env.JWT_SECRET_KEY || 'gapfinder-dev-access-secret-key-2026';
const REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET_KEY || 'gapfinder-dev-refresh-secret-key-2026';

export interface AuthenticatedRequest extends Request {
  user?: StoredUser;
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf-8');
}

interface JwtPayload {
  sub: string;
  email: string;
  type: 'access' | 'refresh';
  iat: number;
  exp: number;
}

function signJwt(payload: JwtPayload, secret: string): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = crypto.createHmac('sha256', secret).update(data).digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

function verifyJwt(token: string, secret: string, expectedType: 'access' | 'refresh'): JwtPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token.');
  }
  const [header, body, sigB64] = parts;
  const data = `${header}.${body}`;
  const expectedSig = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('Invalid token signature.');
  }

  const parsed = JSON.parse(base64UrlDecode(body)) as JwtPayload;
  if (parsed.type !== expectedType || !parsed.sub) {
    throw new Error('Invalid token type.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (parsed.exp < nowSec) {
    throw new Error('Token has expired.');
  }
  return parsed;
}

export function createAccessToken(userId: number, email: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  return signJwt(
    {
      sub: String(userId),
      email,
      type: 'access',
      iat: nowSec,
      exp: nowSec + 60 * 60 * 4,
    },
    ACCESS_SECRET,
  );
}

export function createRefreshToken(userId: number, email: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  return signJwt(
    {
      sub: String(userId),
      email,
      type: 'refresh',
      iat: nowSec,
      exp: nowSec + 60 * 60 * 24 * 7,
    },
    REFRESH_SECRET,
  );
}

export function verifyRefreshToken(token: string): JwtPayload {
  return verifyJwt(token, REFRESH_SECRET, 'refresh');
}

export function serializeUser(user: StoredUser) {
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    target_exam: user.target_exam,
    study_goal: user.study_goal,
    preferred_quiz_length: user.preferred_quiz_length,
    is_demo: user.is_demo,
    created_at: user.created_at,
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      detail: 'Authentication credentials were not provided.',
      error_code: 'AUTHENTICATION_ERROR',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const payload = verifyJwt(token, ACCESS_SECRET, 'access');
    const userId = Number(payload.sub);
    const store = getStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) {
      res.status(401).json({
        detail: 'Authenticated user account no longer exists.',
        error_code: 'AUTHENTICATION_ERROR',
      });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    res.status(401).json({
      detail: err instanceof Error ? err.message : 'Invalid or expired access token.',
      error_code: 'AUTHENTICATION_ERROR',
    });
  }
}

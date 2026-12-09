import { Router, type Request, type Response } from 'express';
import {
  createAccessToken,
  createRefreshToken,
  hashPassword,
  requireAuth,
  serializeUser,
  verifyPassword,
  verifyRefreshToken,
  type AuthenticatedRequest,
} from '../auth.ts';
import { ensureDemoUserSeeded } from '../seedDemo.ts';
import { getStore, nextId, nowIso, saveStore, type StoredUser } from '../store.ts';
import { HttpError } from '../utils/http.ts';

function buildTokenResponse(user: StoredUser) {
  return {
    access_token: createAccessToken(user.id, user.email),
    refresh_token: createRefreshToken(user.id, user.email),
    token_type: 'bearer',
    user: serializeUser(user),
  };
}

export function createAuthRouter(): Router {
  const router = Router();

  router.post('/register', (req: Request, res: Response) => {
    const { email, full_name, password, target_exam, study_goal } = req.body ?? {};
    const normalizedEmail = String(email ?? '').trim().toLowerCase();
    const cleanName = String(full_name ?? '').trim();
    const rawPassword = String(password ?? '');

    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      throw new HttpError(422, 'Valid email address is required.');
    }
    if (cleanName.length < 2) {
      throw new HttpError(422, 'Full name must be at least 2 characters.');
    }
    if (rawPassword.length < 8) {
      throw new HttpError(422, 'Password must be at least 8 characters.');
    }

    const store = getStore();
    if (store.users.some((u) => u.email === normalizedEmail)) {
      throw new HttpError(422, 'An account with this email already exists.');
    }

    const now = nowIso();
    const user: StoredUser = {
      id: nextId('users'),
      email: normalizedEmail,
      full_name: cleanName,
      hashed_password: hashPassword(rawPassword),
      target_exam: target_exam ? String(target_exam).trim() : null,
      study_goal: study_goal ? String(study_goal).trim() : null,
      preferred_quiz_length: 8,
      is_demo: false,
      created_at: now,
      updated_at: now,
    };

    store.users.push(user);
    saveStore();
    res.status(201).json(buildTokenResponse(user));
  });

  router.post('/login', (req: Request, res: Response) => {
    const normalizedEmail = String(req.body?.email ?? '').trim().toLowerCase();
    const rawPassword = String(req.body?.password ?? '');
    const store = getStore();
    const user = store.users.find((u) => u.email === normalizedEmail);

    if (!user || !verifyPassword(rawPassword, user.hashed_password)) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    res.json(buildTokenResponse(user));
  });

  router.post('/demo-login', (_req: Request, res: Response) => {
    const demoUser = ensureDemoUserSeeded();
    res.json(buildTokenResponse(demoUser));
  });

  router.post('/refresh', (req: Request, res: Response) => {
    const refreshToken = String(req.body?.refresh_token ?? '');
    if (!refreshToken) {
      throw new HttpError(401, 'Refresh token is required.');
    }

    try {
      const payload = verifyRefreshToken(refreshToken);
      const userId = Number(payload.sub);
      const user = getStore().users.find((u) => u.id === userId);
      if (!user) {
        throw new HttpError(401, 'User account not found.');
      }
      res.json({
        access_token: createAccessToken(user.id, user.email),
        token_type: 'bearer',
      });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(401, 'Invalid or expired refresh token.');
    }
  });

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json(serializeUser(req.user!));
  });

  router.put('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const {
      full_name,
      target_exam,
      study_goal,
      preferred_quiz_length,
      current_password,
      new_password,
    } = req.body ?? {};

    if (full_name !== undefined) {
      const clean = String(full_name).trim();
      if (clean.length < 2) {
        throw new HttpError(422, 'Full name must be at least 2 characters.');
      }
      user.full_name = clean;
    }
    if (target_exam !== undefined) {
      user.target_exam = String(target_exam).trim() || null;
    }
    if (study_goal !== undefined) {
      user.study_goal = String(study_goal).trim() || null;
    }
    if (preferred_quiz_length !== undefined) {
      const length = Number(preferred_quiz_length);
      if (!Number.isFinite(length) || length < 3 || length > 25) {
        throw new HttpError(422, 'Preferred quiz length must be between 3 and 25.');
      }
      user.preferred_quiz_length = Math.round(length);
    }
    if (new_password !== undefined) {
      const current = String(current_password ?? '');
      const next = String(new_password);
      if (!current || !verifyPassword(current, user.hashed_password)) {
        throw new HttpError(401, 'Current password is incorrect.');
      }
      if (next.length < 8) {
        throw new HttpError(422, 'New password must be at least 8 characters.');
      }
      user.hashed_password = hashPassword(next);
    }

    user.updated_at = nowIso();
    saveStore();
    res.json(serializeUser(user));
  });

  return router;
}

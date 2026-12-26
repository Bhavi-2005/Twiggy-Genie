import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { store } from './db/store.ts';
import { CITIES, type PublicUser, type User } from './types.ts';
import { normalizeAllergens, normalizeDiet } from './guardrails.ts';

export interface AuthenticatedRequest extends Request {
  user?: User;
  bearerToken?: string;
}

const DEFAULT_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const EVAL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function issueTokenForUser(userId: string, ttlMs = DEFAULT_TOKEN_TTL_MS): string {
  const rawToken = `twg_${crypto.randomBytes(32).toString('base64url')}`;
  const token_hash = hashToken(rawToken);
  const now = new Date();
  store.apiTokens.set(token_hash, {
    token_hash,
    user_id: userId,
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + ttlMs).toISOString(),
  });
  store.persist();
  return rawToken;
}

export function resolveUserFromToken(rawToken: string | undefined): User | null {
  if (!rawToken || rawToken.trim().length === 0) return null;
  const token_hash = hashToken(rawToken.trim());
  const record = store.apiTokens.get(token_hash);
  if (!record) return null;
  if (new Date(record.expires_at).getTime() <= Date.now()) {
    store.apiTokens.delete(token_hash);
    store.persist();
    return null;
  }
  return store.users.get(record.user_id) ?? null;
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim();
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const token = extractBearerToken(req);
  const user = resolveUserFromToken(token);
  if (!user) {
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Valid Authorization: Bearer <token> header is required.',
    });
    return;
  }
  req.user = user;
  req.bearerToken = token;
  next();
}

export function toPublicUser(user: User): PublicUser {
  const { password_hash: _passwordHash, ...rest } = user;
  return rest;
}

export const signupSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(6).max(128),
  name: z.string().min(1).max(80).default('Twiggy Diner'),
  address: z.string().min(3).max(240).optional(),
  city: z.enum(CITIES).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'egg', 'nonveg']).optional(),
  allergens: z.array(z.string().max(40)).max(20).optional(),
  default_budget: z.number().finite().min(50).max(25000).optional(),
});

export const loginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});

export const evalTokenSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'egg', 'nonveg']).default('veg'),
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: z.string().min(1).max(80).default('Bengaluru'),
  budget: z.number().finite().min(50).max(50000).optional().default(500),
});

export const profileUpdateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  address: z.string().min(3).max(240).optional(),
  city: z.enum(CITIES).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'egg', 'nonveg']).optional(),
  allergens: z.array(z.string().max(40)).max(20).optional(),
  default_budget: z.number().finite().min(50).max(25000).optional(),
});

export function handleSignup(req: Request, res: Response): void {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid signup payload', details: parsed.error.flatten() });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  if (store.usersByEmail.has(email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const user = store.createUser({
    email,
    password: parsed.data.password,
    name: parsed.data.name,
    address: parsed.data.address,
    city: parsed.data.city,
    diet: normalizeDiet(parsed.data.diet),
    allergens: normalizeAllergens(parsed.data.allergens),
    default_budget: parsed.data.default_budget,
    is_eval_user: false,
  });
  const token = issueTokenForUser(user.id);
  res.status(201).json({ token, user: toPublicUser(user) });
}

export function handleLogin(req: Request, res: Response): void {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload', details: parsed.error.flatten() });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const user = store.usersByEmail.get(email);
  if (!user || !bcrypt.compareSync(parsed.data.password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const token = issueTokenForUser(user.id);
  res.json({ token, user: toPublicUser(user) });
}

/**
 * REQUIRED EXACT CONTRACT:
 * POST /api/eval/token
 * Accepts: { "diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": string[], "city": string, "budget": number }
 * Returns: { "token": "..." }
 */
export function handleEvalToken(req: Request, res: Response): void {
  const parsed = evalTokenSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid eval token payload', details: parsed.error.flatten() });
    return;
  }
  const cityMatch =
    CITIES.find((c) => c.toLowerCase() === parsed.data.city.trim().toLowerCase()) ??
    'Bengaluru';

  const id = crypto.randomBytes(6).toString('hex');
  const randomPassword = crypto.randomBytes(24).toString('base64url');
  const user = store.createUser({
    email: `eval-${id}@eval.twiggygenie.local`,
    password: randomPassword,
    name: `Eval User ${id}`,
    address: `Eval Test District, ${cityMatch}`,
    city: cityMatch,
    diet: normalizeDiet(parsed.data.diet),
    allergens: normalizeAllergens(parsed.data.allergens),
    default_budget: parsed.data.budget,
    is_eval_user: true,
  });

  const token = issueTokenForUser(user.id, EVAL_TOKEN_TTL_MS);
  res.status(201).json({ token });
}

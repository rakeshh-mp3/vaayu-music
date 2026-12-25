import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { CONFIG } from './config.js';
import { db, createId, type User } from './db.js';

export const AUTH_COOKIE = 'vaayu_session';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export interface SessionPayload {
  uid: string;
  role: 'user' | 'owner';
  exp: number;
}

export interface AuthedRequest extends Request {
  user?: User;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function signBase64(data: string): string {
  return crypto.createHmac('sha256', CONFIG.sessionSecret).update(data).digest('base64url');
}

export function createSessionToken(user: User): string {
  const payload: SessionPayload = {
    uid: user.id,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signBase64(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expected = signBase64(encoded);
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.uid || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k === AUTH_COOKIE && v) return decodeURIComponent(v);
    }
  }
  return null;
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: CONFIG.nodeEnv === 'production',
    maxAge: TOKEN_TTL_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE, { path: '/' });
}

export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    favorites: user.favorites,
    recentlyPlayed: user.recentlyPlayed,
    createdAt: user.createdAt,
  };
}

export function hasOwner(): boolean {
  return db.data.users.some((u) => u.role === 'owner' && u.isActive);
}

export function bootstrapOwnerFromEnv(): void {
  if (!CONFIG.ownerEmail || !CONFIG.ownerPassword) return;
  const existing = db.data.users.find((u) => u.email.toLowerCase() === CONFIG.ownerEmail);
  if (existing) {
    if (existing.role !== 'owner') {
      existing.role = 'owner';
      db.saveSync();
    }
    return;
  }
  const now = Date.now();
  db.data.users.push({
    id: createId('usr'),
    email: CONFIG.ownerEmail,
    displayName: CONFIG.ownerName,
    passwordHash: hashPassword(CONFIG.ownerPassword),
    role: 'owner',
    isActive: true,
    favorites: [],
    recentlyPlayed: [],
    createdAt: now,
    lastSeenAt: now,
  });
  db.saveSync();
  console.log(`[auth] Owner admin initialized from environment for ${CONFIG.ownerEmail}`);
}

export function attachOptionalUser(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (token) {
    const payload = verifySessionToken(token);
    if (payload) {
      const user = db.data.users.find((u) => u.id === payload.uid && u.isActive);
      if (user) {
        req.user = user;
      }
    }
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  attachOptionalUser(req, res, () => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    next();
  });
}

export function requireOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.user || req.user.role !== 'owner') {
      res.status(403).json({ error: 'Owner admin access required.' });
      return;
    }
    next();
  });
}

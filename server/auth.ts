import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { sqlite } from './db.ts';
import type { UserRole } from '../src/types/domain.ts';

// Initialize Firebase Admin ONLY for verifyIdToken (requires zero IAM)
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
    }
  }
} catch {
  firebaseProjectId = '';
}

const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

const SESSION_SECRET = process.env.AUTH_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const BOOTSTRAPPED_ADMIN_EMAILS = new Set(
  [
    'automate-with@arvononline.org',
    ...(process.env.PLATFORM_ADMIN_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  ].map((e) => e.toLowerCase()),
);

export function isPlatformAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return BOOTSTRAPPED_ADMIN_EMAILS.has(email.trim().toLowerCase());
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface SessionPayload {
  uid: string;
  email: string;
  fullName: string;
  provider: 'password';
  exp: number;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `sf.${body}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('sf.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed.uid || !parsed.email || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    fullName: string;
    provider: 'google' | 'password';
    isPlatformAdmin: boolean;
  };
}

export async function authenticateToken(token: string): Promise<AuthenticatedRequest['authUser'] | null> {
  if (!token) return null;

  // 1. Check SupportFlow server-signed password session token
  if (token.startsWith('sf.')) {
    const parsed = verifySessionToken(token);
    if (!parsed) return null;
    const row = sqlite
      .prepare(`SELECT uid, email, full_name, status FROM users WHERE uid = ?`)
      .get(parsed.uid) as Record<string, string> | undefined;
    if (!row || row.status === 'suspended') return null;
    return {
      uid: row.uid,
      email: row.email,
      fullName: row.full_name,
      provider: 'password',
      isPlatformAdmin: isPlatformAdminEmail(row.email),
    };
  }

  // 2. Verify Firebase ID token via Admin SDK verifyIdToken (needs no IAM)
  if (adminApp) {
    try {
      const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
      if (!decoded.uid || !decoded.email || decoded.email_verified !== true) {
        return null;
      }
      const userRow = sqlite
        .prepare(`SELECT status FROM users WHERE uid = ?`)
        .get(decoded.uid) as { status?: string } | undefined;
      if (userRow?.status === 'suspended') return null;
      return {
        uid: decoded.uid,
        email: decoded.email.toLowerCase(),
        fullName: decoded.name || decoded.email.split('@')[0],
        provider: 'google',
        isPlatformAdmin: isPlatformAdminEmail(decoded.email),
      };
    } catch {
      return null;
    }
  }

  return null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const user = await authenticateToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return;
  }
  req.authUser = user;
  next();
}

export function getWorkspaceMemberRole(workspaceId: string, uid: string): UserRole | null {
  const ws = sqlite
    .prepare(`SELECT owner_id, status FROM workspaces WHERE id = ?`)
    .get(workspaceId) as { owner_id?: string; status?: string } | undefined;
  if (!ws || ws.status === 'suspended') return null;
  if (ws.owner_id === uid) return 'OWNER';

  const member = sqlite
    .prepare(`SELECT role, status FROM workspace_members WHERE workspace_id = ? AND uid = ?`)
    .get(workspaceId, uid) as { role?: string; status?: string } | undefined;
  if (!member || member.status !== 'active') return null;
  return member.role as UserRole;
}

export function requireWorkspaceRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const workspaceId = req.params.workspaceId || req.body?.workspaceId;
    if (!workspaceId || typeof workspaceId !== 'string') {
      res.status(400).json({ error: 'Workspace identifier is required.' });
      return;
    }
    if (req.authUser.isPlatformAdmin) {
      next();
      return;
    }
    const role = getWorkspaceMemberRole(workspaceId, req.authUser.uid);
    if (!role || !allowedRoles.includes(role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action in this workspace.' });
      return;
    }
    next();
  };
}

export function requirePlatformAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.authUser.isPlatformAdmin) {
    res.status(403).json({ error: 'Platform administrator privileges required.' });
    return;
  }
  next();
}

// Sliding-window in-memory rate limiter with bounded cleanup
const rateBuckets = new Map<string, { timestamps: number[]; expiresAt: number }>();

export function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    if (rateBuckets.size > 2000) {
      for (const [k, entry] of rateBuckets.entries()) {
        if (entry.expiresAt <= now) {
          rateBuckets.delete(k);
        }
      }
    }
    const existing = rateBuckets.get(key);
    const history = existing ? existing.timestamps.filter((ts) => now - ts < windowMs) : [];
    if (history.length >= maxRequests) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait a moment and try again.',
      });
      return;
    }
    history.push(now);
    rateBuckets.set(key, { timestamps: history, expiresAt: now + windowMs });
    next();
  };
}

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const COOKIE_NAME = 'benchcraft_admin_session';
const BOOT_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (process.env.ADMIN_PASSWORD) {
    return crypto
      .createHash('sha256')
      .update(`benchcraft-session:${process.env.ADMIN_PASSWORD}`)
      .digest('hex');
  }
  return BOOT_FALLBACK_SECRET;
}

export function isAuthRequired(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

export function getAdminUsername(): string {
  return (process.env.ADMIN_USERNAME || 'admin').trim();
}

function timingSafeCompare(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function signToken(username: string, expiresAtMs: number): string {
  const payload = Buffer.from(JSON.stringify({ u: username, exp: expiresAtMs })).toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): { username: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  if (!timingSafeCompare(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      u?: string;
      exp?: number;
    };
    if (!decoded.u || !decoded.exp || Date.now() > decoded.exp) return null;
    return { username: decoded.u };
  } catch {
    return null;
  }
}

export function checkAdminRequest(req: Request): {
  authRequired: boolean;
  authenticated: boolean;
  username: string | null;
  method: 'open_local' | 'cookie' | 'bearer' | 'cf_access' | 'none';
} {
  if (!isAuthRequired()) {
    return {
      authRequired: false,
      authenticated: true,
      username: getAdminUsername(),
      method: 'open_local',
    };
  }

  // 1. Optional Cloudflare Access email assertion when behind Cloudflare Zero Trust
  if (
    process.env.TRUST_CF_ACCESS === 'true' &&
    typeof req.headers['cf-access-authenticated-user-email'] === 'string' &&
    req.headers['cf-access-authenticated-user-email'].includes('@')
  ) {
    return {
      authRequired: true,
      authenticated: true,
      username: req.headers['cf-access-authenticated-user-email'],
      method: 'cf_access',
    };
  }

  // 2. Headless Bearer API token (for AWS EventBridge Scheduler / Cloudflare Cron / CI)
  const apiToken = process.env.ADMIN_API_TOKEN?.trim();
  const authHeader = req.headers.authorization;
  if (apiToken && authHeader?.startsWith('Bearer ')) {
    const provided = authHeader.slice(7).trim();
    if (timingSafeCompare(provided, apiToken)) {
      return {
        authRequired: true,
        authenticated: true,
        username: 'scheduler',
        method: 'bearer',
      };
    }
  }

  // 3. Signed HttpOnly session cookie
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[COOKIE_NAME];
  if (rawToken) {
    const verified = verifyToken(rawToken);
    if (verified) {
      return {
        authRequired: true,
        authenticated: true,
        username: verified.username,
        method: 'cookie',
      };
    }
  }

  return {
    authRequired: true,
    authenticated: false,
    username: null,
    method: 'none',
  };
}

export function verifyLoginCredentials(username: string, password: string): boolean {
  const expectedPass = process.env.ADMIN_PASSWORD?.trim();
  if (!expectedPass) return true;
  const expectedUser = getAdminUsername();
  return timingSafeCompare(username.trim(), expectedUser) && timingSafeCompare(password, expectedPass);
}

export function setAdminSessionCookie(res: Response, username: string): void {
  const maxAgeSec = 60 * 60 * 24 * 7; // 7 days
  const token = signToken(username, Date.now() + maxAgeSec * 1000);
  const isProd = process.env.NODE_ENV === 'production';
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isProd && process.env.COOKIE_SECURE !== 'false') {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearAdminSessionCookie(res: Response): void {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const status = checkAdminRequest(req);
  if (status.authenticated) {
    next();
    return;
  }
  res.status(401).json({
    error: 'Owner authentication required. Sign in at /studio or supply a Bearer ADMIN_API_TOKEN.',
    authRequired: true,
  });
}

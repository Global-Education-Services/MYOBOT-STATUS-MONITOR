import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { RoleType } from '@prisma/client';
import { prisma } from './prisma';

export const SESSION_COOKIE_NAME = 'myobot_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: RoleType;
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET || 'myobot-dev-session-secret-change-me-in-production';
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.userId || !payload.email || !payload.role) {
      return null;
    }
    return {
      userId: String(payload.userId),
      email: String(payload.email),
      name: String(payload.name || ''),
      role: payload.role as RoleType,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function getSessionFromRequest(req: NextRequest): Promise<SessionPayload | null> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export function setSessionCookie(res: NextResponse, token: string): void {
  const isHttps = (process.env.APP_URL || '').startsWith('https://');
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && isHttps,
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function hasRequiredRole(userRole: RoleType, allowedRoles: RoleType[]): boolean {
  return allowedRoles.includes(userRole);
}

export async function requireAuth(
  req: NextRequest,
  allowedRoles?: RoleType[]
): Promise<{ session: SessionPayload } | { error: NextResponse }> {
  // No-login mode enabled by default ("no need login for now") unless REQUIRE_AUTH=true
  if (process.env.REQUIRE_AUTH !== 'true') {
    return {
      session: {
        userId: 'local-admin',
        email: 'admin@myobot.local',
        name: 'MYOBOT Admin',
        role: RoleType.ADMIN,
      },
    };
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return {
      error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  if (allowedRoles && !hasRequiredRole(session.role, allowedRoles)) {
    return {
      error: NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 }),
    };
  }

  return { session };
}

/**
 * Simple CSRF origin check for state-changing requests.
 */
export function verifyCsrfOrigin(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (!origin || !host) {
    return true; // Non-browser API clients or same-origin without Origin header
  }
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

// Sliding-window in-memory rate limiter
const rateLimitMap = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  limit: number = 60,
  windowMs: number = 60_000
): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const timestamps = (rateLimitMap.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= limit) {
    rateLimitMap.set(key, timestamps);
    return { allowed: false, remaining: 0 };
  }
  timestamps.push(now);
  rateLimitMap.set(key, timestamps);
  return { allowed: true, remaining: limit - timestamps.length };
}

export async function recordAuditLog(params: {
  userId?: string | null;
  userEmail?: string | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  details?: unknown;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    const { convexApi, getConvexClient } = await import('./convex-client');
    await getConvexClient().mutation(convexApi.operations.createAuditLog, {
      userEmail: params.userEmail ?? 'admin@myobot.local',
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId ?? undefined,
      details: params.details ? JSON.parse(JSON.stringify(params.details)) : undefined,
      ipAddress: params.ipAddress ?? undefined,
    });
  } catch {
    // Non-blocking audit log write
  }
}

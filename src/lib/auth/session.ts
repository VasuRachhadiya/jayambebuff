import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getPool } from "@/lib/db/pool";
import { ensureDatabaseInitialized } from "@/lib/db/init";
import type { OwnerProfileDTO, SessionInfoDTO } from "@/lib/types";

export const SESSION_COOKIE_NAME = "jab_session";
export const CSRF_COOKIE_NAME = "jab_csrf";
// 10 years in seconds: persistent across browser/device restarts until explicit Log Out
const PERSISTENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 365 * 10;

function isSecureCookie(): boolean {
  return process.env.NODE_ENV === "production";
}

function hashToken(token: string): string {
  const secret = process.env.SESSION_SECRET ?? "jay-ambe-buff-session-pepper";
  return crypto
    .createHmac("sha256", secret)
    .update(token)
    .digest("hex");
}

function parseDeviceLabel(userAgent: string | null): string {
  if (!userAgent) return "Unknown Device";
  const ua = userAgent.toLowerCase();
  const os = ua.includes("iphone")
    ? "iPhone"
    : ua.includes("ipad")
      ? "iPad"
      : ua.includes("android")
        ? "Android"
        : ua.includes("windows")
          ? "Windows PC"
          : ua.includes("mac os") || ua.includes("macintosh")
            ? "Mac"
            : ua.includes("linux")
              ? "Linux"
              : "Device";

  const browser = ua.includes("edg/")
    ? "Edge"
    : ua.includes("opr/") || ua.includes("opera")
      ? "Opera"
      : ua.includes("chrome/")
        ? "Chrome"
        : ua.includes("firefox/")
          ? "Firefox"
          : ua.includes("safari/")
            ? "Safari"
            : "Browser";

  return `${os} · ${browser}`;
}

export interface AuthenticatedOwner {
  ownerId: string;
  username: string;
  sessionId: string;
}

export async function authenticateCredentials(
  username: string,
  password: string
): Promise<{ id: string; username: string } | null> {
  await ensureDatabaseInitialized();
  const pool = getPool();
  const { rows } = await pool.query<{
    id: string;
    username: string;
    password_hash: string;
  }>(
    `SELECT id, username, password_hash
     FROM owners
     WHERE LOWER(username) = LOWER($1)
     LIMIT 1`,
    [username.trim()]
  );

  const owner = rows[0];
  if (!owner) return null;

  // Enforce exact case-sensitive username match after lookup or allow exact match
  if (owner.username !== username.trim()) {
    return null;
  }

  const valid = await bcrypt.compare(password, owner.password_hash);
  if (!valid) return null;

  return { id: owner.id, username: owner.username };
}

export async function createOwnerSession(
  ownerId: string,
  userAgent: string | null
): Promise<{ rawSessionToken: string; csrfToken: string; sessionId: string }> {
  await ensureDatabaseInitialized();
  const pool = getPool();
  const sessionId = crypto.randomUUID();
  const rawSessionToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawSessionToken);
  const csrfToken = crypto.randomBytes(24).toString("base64url");
  const deviceLabel = parseDeviceLabel(userAgent);

  await pool.query(
    `INSERT INTO sessions (id, owner_id, token_hash, user_agent, device_label)
     VALUES ($1, $2, $3, $4, $5)`,
    [sessionId, ownerId, tokenHash, userAgent ?? "", deviceLabel]
  );

  return { rawSessionToken, csrfToken, sessionId };
}

export function attachSessionCookies(
  res: NextResponse,
  rawSessionToken: string,
  csrfToken: string
): void {
  const secure = isSecureCookie();
  const expires = new Date(Date.now() + PERSISTENT_MAX_AGE_SECONDS * 1000);

  res.cookies.set(SESSION_COOKIE_NAME, rawSessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: PERSISTENT_MAX_AGE_SECONDS,
    expires,
  });

  res.cookies.set(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: PERSISTENT_MAX_AGE_SECONDS,
    expires,
  });
}

export function clearSessionCookies(res: NextResponse): void {
  const secure = isSecureCookie();
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(CSRF_COOKIE_NAME, "", {
    httpOnly: false,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentOwner(): Promise<AuthenticatedOwner | null> {
  try {
    await ensureDatabaseInitialized();
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!rawToken) return null;

    const tokenHash = hashToken(rawToken);
    const pool = getPool();
    const { rows } = await pool.query<{
      session_id: string;
      owner_id: string;
      username: string;
    }>(
      `SELECT s.id AS session_id, o.id AS owner_id, o.username
       FROM sessions s
       JOIN owners o ON o.id = s.owner_id
       WHERE s.token_hash = $1
         AND s.revoked_at IS NULL
       LIMIT 1`,
      [tokenHash]
    );

    const row = rows[0];
    if (!row) return null;

    // Best-effort touch last_seen_at without blocking response
    pool
      .query(
        `UPDATE sessions
         SET last_seen_at = NOW()
         WHERE id = $1 AND last_seen_at < NOW() - INTERVAL '5 minutes'`,
        [row.session_id]
      )
      .catch(() => {});

    return {
      ownerId: row.owner_id,
      username: row.username,
      sessionId: row.session_id,
    };
  } catch {
    return null;
  }
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return;

  await ensureDatabaseInitialized();
  const pool = getPool();
  await pool.query(
    `UPDATE sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
    [hashToken(rawToken)]
  );
}

export async function revokeOtherSessions(
  ownerId: string,
  currentSessionId: string
): Promise<number> {
  await ensureDatabaseInitialized();
  const pool = getPool();
  const result = await pool.query(
    `UPDATE sessions
     SET revoked_at = NOW()
     WHERE owner_id = $1 AND id <> $2 AND revoked_at IS NULL`,
    [ownerId, currentSessionId]
  );
  return result.rowCount ?? 0;
}

export async function getOwnerProfile(
  ownerId: string,
  currentSessionId: string
): Promise<OwnerProfileDTO | null> {
  await ensureDatabaseInitialized();
  const pool = getPool();

  const ownerRes = await pool.query<{ id: string; username: string }>(
    `SELECT id, username FROM owners WHERE id = $1 LIMIT 1`,
    [ownerId]
  );
  const owner = ownerRes.rows[0];
  if (!owner) return null;

  const sessionsRes = await pool.query<{
    id: string;
    device_label: string | null;
    user_agent: string | null;
    created_at: Date;
    last_seen_at: Date;
  }>(
    `SELECT id, device_label, user_agent, created_at, last_seen_at
     FROM sessions
     WHERE owner_id = $1 AND revoked_at IS NULL
     ORDER BY last_seen_at DESC`,
    [ownerId]
  );

  const activeSessions: SessionInfoDTO[] = sessionsRes.rows.map((s) => ({
    id: s.id,
    deviceLabel: s.device_label ?? "Unknown Device",
    userAgent: s.user_agent ?? "",
    createdAt: s.created_at.toISOString(),
    lastSeenAt: s.last_seen_at.toISOString(),
    isCurrent: s.id === currentSessionId,
  }));

  return {
    id: owner.id,
    username: owner.username,
    activeSessions,
  };
}

export async function updateOwnerCredentials(params: {
  ownerId: string;
  currentPassword: string;
  newUsername?: string;
  newPassword?: string;
}): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  await ensureDatabaseInitialized();
  const pool = getPool();
  const { rows } = await pool.query<{
    id: string;
    username: string;
    password_hash: string;
  }>(`SELECT id, username, password_hash FROM owners WHERE id = $1 LIMIT 1`, [
    params.ownerId,
  ]);

  const owner = rows[0];
  if (!owner) {
    return { ok: false, error: "Owner account not found." };
  }

  const valid = await bcrypt.compare(
    params.currentPassword,
    owner.password_hash
  );
  if (!valid) {
    return { ok: false, error: "Current password is incorrect." };
  }

  const nextUsername = params.newUsername ?? owner.username;
  const nextPasswordHash = params.newPassword
    ? await bcrypt.hash(params.newPassword, 12)
    : owner.password_hash;

  await pool.query(
    `UPDATE owners
     SET username = $1, password_hash = $2, updated_at = NOW()
     WHERE id = $3`,
    [nextUsername, nextPasswordHash, params.ownerId]
  );

  return { ok: true, username: nextUsername };
}

/**
 * Validates Origin/Host (for same-origin requests) and double-submit CSRF header
 * on authenticated state-changing requests.
 */
export function verifyCsrf(
  req: NextRequest,
  requireCsrfHeader = true
): { valid: boolean; reason?: string } {
  const host = req.headers.get("host");
  const origin = req.headers.get("origin");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return { valid: false, reason: "Cross-origin request rejected." };
      }
    } catch {
      return { valid: false, reason: "Invalid Origin header." };
    }
  }

  if (requireCsrfHeader) {
    const cookieToken = req.cookies.get(CSRF_COOKIE_NAME)?.value;
    const headerToken = req.headers.get("x-csrf-token");
    if (!cookieToken || !headerToken || cookieToken !== headerToken) {
      return { valid: false, reason: "Missing or invalid CSRF token." };
    }
  }

  return { valid: true };
}

export async function getCsrfCookieOrCreate(): Promise<string> {
  const cookieStore = await cookies();
  return (
    cookieStore.get(CSRF_COOKIE_NAME)?.value ??
    crypto.randomBytes(24).toString("base64url")
  );
}

export async function getRequestUserAgent(): Promise<string | null> {
  const hdrs = await headers();
  return hdrs.get("user-agent");
}

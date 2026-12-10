import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookies,
  revokeCurrentSession,
  verifyCsrf,
} from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const csrf = verifyCsrf(req, true);
  if (!csrf.valid) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  try {
    await revokeCurrentSession();
  } catch (err) {
    console.error("Logout revoke error:", err);
  }

  const res = NextResponse.json({ ok: true });
  clearSessionCookies(res, req);
  return res;
}

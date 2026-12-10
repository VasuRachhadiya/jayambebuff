import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, getCurrentOwner } from "@/lib/auth/session";

export async function GET(req: NextRequest) {
  const owner = await getCurrentOwner();
  if (!owner) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const res = NextResponse.json({
    authenticated: true,
    owner: { id: owner.ownerId, username: owner.username },
  });

  if (!req.cookies.get(CSRF_COOKIE_NAME)?.value) {
    const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol;
    const isHttps = proto.replace(":", "").toLowerCase() === "https";
    res.cookies.set(CSRF_COOKIE_NAME, crypto.randomBytes(24).toString("base64url"), {
      httpOnly: false,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 365 * 10,
    });
  }

  return res;
}

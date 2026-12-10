import { NextRequest, NextResponse } from "next/server";
import { loginSchema } from "@/lib/validation";
import {
  attachSessionCookies,
  authenticateCredentials,
  createOwnerSession,
  verifyCsrf,
} from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const csrf = verifyCsrf(req, false);
  if (!csrf.valid) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid credentials format.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  try {
    const owner = await authenticateCredentials(
      parsed.data.username,
      parsed.data.password
    );
    if (!owner) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    const userAgent = req.headers.get("user-agent");
    const { rawSessionToken, csrfToken } = await createOwnerSession(
      owner.id,
      owner.username,
      userAgent
    );

    const res = NextResponse.json({
      ok: true,
      owner: { id: owner.id, username: owner.username },
    });
    attachSessionCookies(res, rawSessionToken, csrfToken, req);
    return res;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    );
  }
}

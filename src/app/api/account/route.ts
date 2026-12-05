import { NextRequest, NextResponse } from "next/server";
import {
  getCurrentOwner,
  getOwnerProfile,
  revokeOtherSessions,
  updateOwnerCredentials,
  verifyCsrf,
} from "@/lib/auth/session";
import { updateCredentialsSchema } from "@/lib/validation";

export async function GET() {
  const owner = await getCurrentOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const profile = await getOwnerProfile(owner.ownerId, owner.sessionId);
  if (!profile) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  return NextResponse.json({ profile });
}

export async function PATCH(req: NextRequest) {
  const csrf = verifyCsrf(req, true);
  if (!csrf.valid) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const owner = await getCurrentOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.action === "revoke_others") {
    const revokedCount = await revokeOtherSessions(
      owner.ownerId,
      owner.sessionId
    );
    const profile = await getOwnerProfile(owner.ownerId, owner.sessionId);
    return NextResponse.json({ ok: true, revokedCount, profile });
  }

  const parsed = updateCredentialsSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid input.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const result = await updateOwnerCredentials({
    ownerId: owner.ownerId,
    currentPassword: parsed.data.currentPassword,
    newUsername: parsed.data.newUsername,
    newPassword: parsed.data.newPassword,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  const profile = await getOwnerProfile(owner.ownerId, owner.sessionId);
  return NextResponse.json({
    ok: true,
    username: result.username,
    profile,
  });
}

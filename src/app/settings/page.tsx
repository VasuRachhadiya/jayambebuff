import { redirect } from "next/navigation";
import { getCurrentOwner, getOwnerProfile } from "@/lib/auth/session";
import { getPdfBackupAdapter } from "@/lib/storage/backup-adapter";
import { AccountSettingsClient } from "@/components/AccountSettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const owner = await getCurrentOwner();
  if (!owner) {
    redirect("/login");
  }

  const profile = await getOwnerProfile(owner.ownerId, owner.sessionId);
  if (!profile) {
    redirect("/login");
  }

  const driveConfigured = getPdfBackupAdapter().isConfigured();

  return (
    <AccountSettingsClient
      initialProfile={profile}
      driveConfigured={driveConfigured}
    />
  );
}

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Cloud,
  Laptop,
  Lock,
  LogOut,
  Save,
  Shield,
  User,
} from "lucide-react";
import type { OwnerProfileDTO } from "@/lib/types";
import { apiFetch } from "@/lib/client-api";
import { ThemeToggle } from "./ThemeToggle";

interface AccountSettingsClientProps {
  initialProfile: OwnerProfileDTO;
  driveConfigured: boolean;
}

export function AccountSettingsClient({
  initialProfile,
  driveConfigured,
}: AccountSettingsClientProps) {
  const router = useRouter();
  const [profile, setProfile] = useState<OwnerProfileDTO>(initialProfile);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newUsername, setNewUsername] = useState(initialProfile.username);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const usernameChecks = useMemo(() => {
    const trimmed = newUsername.trim();
    return {
      minLength: trimmed.length >= 3,
      noSpaces: !/\s/.test(trimmed) && trimmed.length > 0,
    };
  }, [newUsername]);

  const passwordChecks = useMemo(() => {
    return {
      minLength: newPassword.length >= 8,
      upper: /[A-Z]/.test(newPassword),
      lower: /[a-z]/.test(newPassword),
      number: /[0-9]/.test(newPassword),
      special: /[^A-Za-z0-9]/.test(newPassword),
    };
  }, [newPassword]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!currentPassword) {
      setError("Please enter your current password to confirm changes.");
      return;
    }

    const usernameChanged = newUsername.trim() !== profile.username;
    const passwordChanged = newPassword.length > 0;

    if (!usernameChanged && !passwordChanged) {
      setError("Change the username or enter a new password to update.");
      return;
    }

    if (usernameChanged && (!usernameChecks.minLength || !usernameChecks.noSpaces)) {
      setError("Username must be at least 3 characters with no spaces.");
      return;
    }

    if (passwordChanged) {
      if (
        !passwordChecks.minLength ||
        !passwordChecks.upper ||
        !passwordChecks.lower ||
        !passwordChecks.number ||
        !passwordChecks.special
      ) {
        setError("New password does not meet all security requirements.");
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setError("New password and confirmation do not match.");
        return;
      }
    }

    setSaving(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        username: string;
        profile: OwnerProfileDTO;
      }>("/api/account", {
        method: "PATCH",
        body: JSON.stringify({
          currentPassword,
          ...(usernameChanged ? { newUsername: newUsername.trim() } : {}),
          ...(passwordChanged ? { newPassword } : {}),
        }),
      });

      setProfile(res.profile);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setSuccess("Owner credentials updated successfully.");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update credentials."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeOthers = async () => {
    setRevoking(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        revokedCount: number;
        profile: OwnerProfileDTO;
      }>("/api/account", {
        method: "PATCH",
        body: JSON.stringify({ action: "revoke_others" }),
      });
      setProfile(res.profile);
      setSuccess(
        res.revokedCount > 0
          ? `Signed out ${res.revokedCount} other device(s).`
          : "No other active devices were signed in."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to sign out other devices."
      );
    } finally {
      setRevoking(false);
    }
  };

  const renderCheck = (ok: boolean, label: string) => (
    <div
      className={`flex items-center gap-1.5 text-xs ${
        ok
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-stone-500 dark:text-zinc-400"
      }`}
    >
      {ok ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <Circle className="h-3.5 w-3.5 shrink-0" />
      )}
      <span>{label}</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-zinc-950">
      <header className="border-b border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div className="max-w-4xl mx-auto px-3.5 sm:px-6 py-3.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <Link
              href="/"
              className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 px-2.5 sm:px-3 py-1.5 text-sm font-medium text-stone-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 truncate">
                Account Settings
              </h1>
              <p className="text-xs text-stone-500 dark:text-zinc-400 truncate">
                JAY AMBE BUFF (JOB WORK)
              </p>
            </div>
          </div>
          <div className="shrink-0">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Credentials Form */}
        <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden shadow-xs">
          <div className="border-b border-stone-200 dark:border-zinc-800 px-5 py-4 flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-[#4C1E0D] dark:text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-zinc-100">
                Update Owner Credentials
              </h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                Change your temporary username or password. Stored hashed with
                bcrypt.
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="p-5 space-y-5">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {success && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
                {success}
              </div>
            )}

            <div>
              <label
                htmlFor="current-password"
                className="block text-sm font-medium text-stone-700 dark:text-zinc-200 mb-1.5"
              >
                Current Password *
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                <input
                  id="current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current Password"
                  required
                  className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 pl-10 pr-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-username"
                  className="block text-sm font-medium text-stone-700 dark:text-zinc-200 mb-1.5"
                >
                  Username
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                  <input
                    id="new-username"
                    type="text"
                    value={newUsername}
                    onChange={(e) =>
                      setNewUsername(e.target.value.replace(/\s/g, ""))
                    }
                    className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 pl-10 pr-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] focus:outline-none"
                  />
                </div>
                <div className="mt-2 space-y-1">
                  {renderCheck(usernameChecks.minLength, "Minimum 3 characters")}
                  {renderCheck(usernameChecks.noSpaces, "No spaces allowed")}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="new-password"
                    className="block text-sm font-medium text-stone-700 dark:text-zinc-200 mb-1.5"
                  >
                    New Password (optional)
                  </label>
                  <input
                    id="new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New Password"
                    className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] focus:outline-none"
                  />
                </div>

                {newPassword.length > 0 && (
                  <>
                    <div>
                      <label
                        htmlFor="confirm-password"
                        className="block text-sm font-medium text-stone-700 dark:text-zinc-200 mb-1.5"
                      >
                        Confirm New Password
                      </label>
                      <input
                        id="confirm-password"
                        type="password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Confirm New Password"
                        className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100 focus:border-[#4C1E0D] focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-1 pt-1">
                      {renderCheck(passwordChecks.minLength, "At least 8 characters")}
                      {renderCheck(passwordChecks.upper, "1 uppercase letter (A-Z)")}
                      {renderCheck(passwordChecks.lower, "1 lowercase letter (a-z)")}
                      {renderCheck(passwordChecks.number, "1 number (0-9)")}
                      {renderCheck(passwordChecks.special, "1 special character")}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-[#4C1E0D] hover:bg-[#642812] disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                <Save className="h-4 w-4" />
                {saving ? "Updating..." : "Save Credentials"}
              </button>
            </div>
          </form>
        </section>

        {/* Active Devices / Sessions */}
        <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden shadow-xs">
          <div className="border-b border-stone-200 dark:border-zinc-800 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Laptop className="h-5 w-5 text-[#4C1E0D] dark:text-amber-400" />
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-zinc-100">
                  Signed-In Devices ({profile.activeSessions.length})
                </h2>
                <p className="text-xs text-stone-500 dark:text-zinc-400">
                  Simultaneous multi-device logins stay active until Log Out.
                </p>
              </div>
            </div>

            {profile.activeSessions.length > 1 && (
              <button
                type="button"
                disabled={revoking}
                onClick={handleRevokeOthers}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                {revoking ? "Signing out..." : "Log out other devices"}
              </button>
            )}
          </div>

          <div className="divide-y divide-stone-100 dark:divide-zinc-800">
            {profile.activeSessions.map((s) => (
              <div
                key={s.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                      {s.deviceLabel}
                    </span>
                    {s.isCurrent && (
                      <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        This Device
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
                    Last active:{" "}
                    {new Date(s.lastSeenAt).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Future Google Drive PDF Backup Status */}
        <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 flex items-start gap-3">
          <Cloud className="h-5 w-5 text-stone-500 dark:text-zinc-400 mt-0.5 shrink-0" />
          <div>
            <h2 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
              Google Drive PDF Backup Adapter
            </h2>
            <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1">
              {driveConfigured
                ? "Google Drive backup credentials detected. Automatic PDF backup hook is active."
                : "Storage adapter interface is active and ready. Challans are persisted in PostgreSQL and PDFs are generated on the fly; set GOOGLE_DRIVE_FOLDER_ID, GOOGLE_DRIVE_CLIENT_EMAIL, and GOOGLE_DRIVE_PRIVATE_KEY later to enable automatic Drive backup."}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

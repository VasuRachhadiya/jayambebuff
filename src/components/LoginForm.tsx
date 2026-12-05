"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, LogIn, ShieldCheck, User } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

function validateLoginInputs(username: string, password: string): string | null {
  const trimmedUser = username.trim();
  if (trimmedUser.length < 3) {
    return "Username must be at least 3 characters.";
  }
  if (/\s/.test(trimmedUser)) {
    return "Username cannot contain spaces.";
  }
  if (password.length < 8) {
    return "Password must be at least 8 characters.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must include at least 1 uppercase letter.";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must include at least 1 lowercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must include at least 1 number.";
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Password must include at least 1 special character.";
  }
  return null;
}

export function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validateLoginInputs(username, password);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Sign in failed. Please check your credentials.");
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-stone-50 dark:bg-zinc-950 px-4 py-6 sm:px-6">
      <div className="flex justify-end max-w-md w-full mx-auto">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md mx-auto my-auto py-8">
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl overflow-hidden">
          <div className="bg-[#4C1E0D] px-6 py-6 text-white">
            <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-widest text-amber-200/90 mb-1.5">
              <ShieldCheck className="h-4 w-4" />
              Owner Portal
            </div>
            <h1 className="text-xl font-bold tracking-tight">
              JAY AMBE BUFF (JOB WORK)
            </h1>
            <p className="text-xs text-stone-200/90 mt-1">
              Delivery Challan Management System
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="username"
                className="block text-sm font-medium text-stone-700 dark:text-zinc-200 mb-1.5"
              >
                Username
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400 dark:text-zinc-500" />
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
                  placeholder="Enter owner username"
                  required
                  className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 pl-10 pr-3.5 py-2.5 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-stone-700 dark:text-zinc-200 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400 dark:text-zinc-500" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                  className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 pl-10 pr-10 py-2.5 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 focus:border-[#4C1E0D] dark:focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-[#4C1E0D]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-600 dark:hover:text-zinc-300 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-stone-500 dark:text-zinc-400">
                Stay signed in across browser restarts until you click Log Out.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#4C1E0D] hover:bg-[#642812] disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>
        </div>
      </div>

      <p className="text-center text-xs text-stone-400 dark:text-zinc-500">
        Authorized owner access only · JAY AMBE BUFF (JOB WORK), Rajkot
      </p>
    </div>
  );
}

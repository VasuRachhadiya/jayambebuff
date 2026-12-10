import bcrypt from "bcryptjs";
import { get, head, put } from "@vercel/blob";
import type { ChallanDTO } from "@/lib/types";
import { hasBlobConfig } from "./backend";

const AUTH_PATH = "jab-state/auth.json";
const CHALLANS_PATH = "jab-state/challans.json";

const INITIAL_OWNER_USERNAME = "Vasu";
const INITIAL_OWNER_TEMP_PASS = "Vasu@1234";

export interface StoredOwner {
  id: string;
  username: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSession {
  id: string;
  ownerId: string;
  tokenHash: string;
  userAgent: string;
  deviceLabel: string;
  createdAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
}

export interface AuthStateDoc {
  owner: StoredOwner;
  sessions: StoredSession[];
}

export interface ChallansStateDoc {
  nextChallanNo: number;
  challans: ChallanDTO[];
}

declare global {
  var __jabMemAuth: AuthStateDoc | undefined;
  var __jabMemChallans: ChallansStateDoc | undefined;
}

async function streamToText(stream: ReadableStream<Uint8Array>): Promise<string> {
  return await new Response(stream).text();
}

async function readStoreJson<T>(pathname: string): Promise<T | null> {
  if (!hasBlobConfig()) {
    if (pathname === AUTH_PATH) {
      return (globalThis.__jabMemAuth as T | undefined) ?? null;
    }
    return (globalThis.__jabMemChallans as T | undefined) ?? null;
  }

  try {
    const result = await get(pathname, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return null;
    }
    const text = await streamToText(result.stream);
    return JSON.parse(text) as T;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("not found") || msg.includes("404")) {
      return null;
    }
    throw err;
  }
}

async function writeStoreJson<T>(pathname: string, data: T): Promise<void> {
  if (!hasBlobConfig()) {
    if (pathname === AUTH_PATH) {
      globalThis.__jabMemAuth = data as AuthStateDoc;
    } else {
      globalThis.__jabMemChallans = data as ChallansStateDoc;
    }
    return;
  }

  await put(pathname, JSON.stringify(data), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}

async function createInitialAuthDoc(): Promise<AuthStateDoc> {
  const now = new Date().toISOString();
  const passwordHash = await bcrypt.hash(INITIAL_OWNER_TEMP_PASS, 12);
  return {
    owner: {
      id: "owner-jay-ambe-buff",
      username: INITIAL_OWNER_USERNAME,
      passwordHash,
      createdAt: now,
      updatedAt: now,
    },
    sessions: [],
  };
}

async function createInitialChallansDoc(): Promise<ChallansStateDoc> {
  return {
    nextChallanNo: 1,
    challans: [],
  };
}

export async function getOrSeedAuthDoc(): Promise<AuthStateDoc> {
  const existing = await readStoreJson<AuthStateDoc>(AUTH_PATH);
  if (existing) return existing;
  const fresh = await createInitialAuthDoc();
  await writeStoreJson(AUTH_PATH, fresh);
  return fresh;
}

export async function mutateAuthDoc<R>(
  fn: (
    doc: AuthStateDoc
  ) => { next: AuthStateDoc; result: R } | Promise<{ next: AuthStateDoc; result: R }>
): Promise<R> {
  const current = await getOrSeedAuthDoc();
  const { next, result } = await fn(current);
  await writeStoreJson(AUTH_PATH, next);
  return result;
}

export async function getOrSeedChallansDoc(): Promise<ChallansStateDoc> {
  const existing = await readStoreJson<ChallansStateDoc>(CHALLANS_PATH);
  if (existing) return existing;
  const fresh = await createInitialChallansDoc();
  await writeStoreJson(CHALLANS_PATH, fresh);
  return fresh;
}

export async function mutateChallansDoc<R>(
  fn: (
    doc: ChallansStateDoc
  ) =>
    | { next: ChallansStateDoc; result: R }
    | Promise<{ next: ChallansStateDoc; result: R }>
): Promise<R> {
  const current = await getOrSeedChallansDoc();
  const { next, result } = await fn(current);
  await writeStoreJson(CHALLANS_PATH, next);
  return result;
}

export async function getChallansBlobSyncMeta(): Promise<{
  count: number;
  latestUpdatedAt: string | null;
  maxChallanNo: number;
}> {
  if (hasBlobConfig()) {
    try {
      const info = await head(CHALLANS_PATH);
      return {
        count: info.size,
        latestUpdatedAt: info.uploadedAt.toISOString(),
        maxChallanNo: 0,
      };
    } catch {
      return { count: 0, latestUpdatedAt: null, maxChallanNo: 0 };
    }
  }

  const doc = await getOrSeedChallansDoc();
  let latest: string | null = null;
  let maxNo = 0;
  for (const c of doc.challans) {
    if (c.challanNo > maxNo) maxNo = c.challanNo;
    if (!latest || c.updatedAt > latest) latest = c.updatedAt;
  }
  return {
    count: doc.challans.length,
    latestUpdatedAt: latest,
    maxChallanNo: maxNo,
  };
}

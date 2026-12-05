import crypto from "crypto";
import bcrypt from "bcryptjs";
import { get, head, put, BlobPreconditionFailedError } from "@vercel/blob";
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

async function streamToText(stream: ReadableStream<Uint8Array>): Promise<string> {
  return await new Response(stream).text();
}

async function readLocalJson<T>(relPath: string): Promise<{
  data: T | null;
  etag: string | undefined;
}> {
  const fs = await import("fs/promises");
  const path = await import("path");
  const fullPath = path.join(process.cwd(), ".data", relPath);
  try {
    const raw = await fs.readFile(fullPath, "utf8");
    return {
      data: JSON.parse(raw) as T,
      etag: crypto.createHash("sha256").update(raw).digest("hex"),
    };
  } catch {
    return { data: null, etag: undefined };
  }
}

async function writeLocalJson<T>(relPath: string, data: T): Promise<void> {
  const fs = await import("fs/promises");
  const path = await import("path");
  const fullPath = path.join(process.cwd(), ".data", relPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, JSON.stringify(data, null, 2), "utf8");
}

async function readBlobJson<T>(pathname: string): Promise<{
  data: T | null;
  etag: string | undefined;
}> {
  if (!hasBlobConfig()) {
    return readLocalJson<T>(pathname);
  }

  try {
    const result = await get(pathname, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return { data: null, etag: undefined };
    }
    const text = await streamToText(result.stream);
    return {
      data: JSON.parse(text) as T,
      etag: result.blob.etag,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("not found") || msg.includes("404")) {
      return { data: null, etag: undefined };
    }
    throw err;
  }
}

async function writeBlobJson<T>(
  pathname: string,
  data: T,
  ifMatch?: string
): Promise<void> {
  if (!hasBlobConfig()) {
    await writeLocalJson(pathname, data);
    return;
  }

  await put(pathname, JSON.stringify(data), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    ...(ifMatch ? { ifMatch } : {}),
  });
}

async function updateWithRetry<T>(
  pathname: string,
  initializer: () => Promise<T>,
  mutator: (current: T) => { next: T; result: unknown } | Promise<{ next: T; result: unknown }>
): Promise<{ state: T; result: unknown }> {
  const maxAttempts = 5;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const { data, etag } = await readBlobJson<T>(pathname);
    let current = data;
    if (!current) {
      current = await initializer();
      await writeBlobJson(pathname, current);
      // Re-read to get current ETag cleanly
      const reread = await readBlobJson<T>(pathname);
      const target = reread.data ?? current;
      const { next, result } = await mutator(target);
      try {
        await writeBlobJson(pathname, next, reread.etag);
        return { state: next, result };
      } catch (err) {
        if (err instanceof BlobPreconditionFailedError && attempt < maxAttempts - 1) {
          continue;
        }
        throw err;
      }
    }

    const { next, result } = await mutator(current);
    try {
      await writeBlobJson(pathname, next, etag);
      return { state: next, result };
    } catch (err) {
      if (err instanceof BlobPreconditionFailedError && attempt < maxAttempts - 1) {
        continue;
      }
      throw err;
    }
  }

  throw new Error("Concurrent update conflict. Please try again.");
}

async function createInitialAuthDoc(): Promise<AuthStateDoc> {
  const now = new Date().toISOString();
  const passwordHash = await bcrypt.hash(INITIAL_OWNER_TEMP_PASS, 12);
  return {
    owner: {
      id: crypto.randomUUID(),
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
  const { data } = await readBlobJson<AuthStateDoc>(AUTH_PATH);
  if (data) return data;
  const fresh = await createInitialAuthDoc();
  await writeBlobJson(AUTH_PATH, fresh);
  return fresh;
}

export async function mutateAuthDoc<R>(
  fn: (doc: AuthStateDoc) => { next: AuthStateDoc; result: R } | Promise<{ next: AuthStateDoc; result: R }>
): Promise<R> {
  const { result } = await updateWithRetry<AuthStateDoc>(
    AUTH_PATH,
    createInitialAuthDoc,
    fn
  );
  return result as R;
}

export async function getOrSeedChallansDoc(): Promise<ChallansStateDoc> {
  const { data } = await readBlobJson<ChallansStateDoc>(CHALLANS_PATH);
  if (data) return data;
  const fresh = await createInitialChallansDoc();
  await writeBlobJson(CHALLANS_PATH, fresh);
  return fresh;
}

export async function mutateChallansDoc<R>(
  fn: (doc: ChallansStateDoc) => { next: ChallansStateDoc; result: R } | Promise<{ next: ChallansStateDoc; result: R }>
): Promise<R> {
  const { result } = await updateWithRetry<ChallansStateDoc>(
    CHALLANS_PATH,
    createInitialChallansDoc,
    fn
  );
  return result as R;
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

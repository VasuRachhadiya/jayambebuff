export type StorageBackendKind = "postgres" | "blob" | "memory";

export function hasPostgresConfig(): boolean {
  return Boolean(
    process.env.DATABASE_URL_POOLED ??
      process.env.POSTGRES_PRISMA_URL ??
      process.env.POSTGRES_URL ??
      process.env.DATABASE_URL
  );
}

export function hasBlobConfig(): boolean {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN ||
      (process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN)
  );
}

export function getStorageBackend(): StorageBackendKind {
  if (hasPostgresConfig()) return "postgres";
  if (hasBlobConfig()) return "blob";
  return "memory";
}

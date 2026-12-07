import fs from "fs";

/**
 * Local JSON stores live in the deployed bundle, which is read-only on
 * serverless hosts (Vercel mounts it at /var/task). Writes there can never
 * persist, so skip them instead of logging EROFS on every request.
 * Supabase stays the source of truth in production.
 */
let readOnly = Boolean(process.env.VERCEL);

const READ_ONLY_CODES = new Set(["EROFS", "EPERM", "EACCES"]);

export function isLocalStoreWritable(): boolean {
  return !readOnly;
}

/**
 * Writes a local JSON store file. Silently no-ops on a read-only filesystem
 * (and remembers that, so later writes are skipped); rethrows anything else.
 */
export function writeLocalStoreFile(filePath: string, contents: string): void {
  if (readOnly) return;
  try {
    fs.writeFileSync(filePath, contents, "utf-8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code && READ_ONLY_CODES.has(code)) {
      readOnly = true;
      return;
    }
    throw err;
  }
}

import { lstat, link, mkdir, readFile, rmdir, unlink } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { isAbsolute, join, sep } from "node:path";
import { resolveRealPath } from "./real-path.js";
import { prepareExport, publicCatalog } from "./security-export.js";
import { checkoutRoot, externalFile, importFeed } from "./security-import.js";

interface Refresh {
  inbox: string;
  digest: string;
  catalog: string;
  token: string;
  approved: string;
  feed: string;
}

// The collector and promoter run separately. Never turn collector output
// into approval or let a directory listing choose the candidate.
export async function refreshFeed(cwd: string, stage: string, options: Refresh) {
  const { inbox, digest, catalog, token, approved, feed } = options;
  const root = await checkoutRoot(cwd);
  if (!isAbsolute(inbox) || !(await lstat(inbox)).isDirectory() || !/^[a-f0-9]{64}$/.test(digest)) {
    throw new Error("Invalid refresh configuration");
  }
  if (stage === "prepare") {
    const destination = join(inbox, randomUUID());
    const result = await prepareExport(cwd, { catalog, digest, token, destination });
    try {
      const path = await externalFile(join(inbox, result.sha256 + ".json"), root, true);
      await link(destination, path);
    } finally {
      await unlink(destination);
    }
    return result;
  }
  if (stage !== "promote" || !/^[a-f0-9]{64}$/.test(approved)) throw new Error("Approval required");
  const input = await externalFile(catalog, root);
  const names = await publicCatalog(input, digest);
  const source = join(inbox, approved + ".json");
  const target = await externalFile(feed, root, true);
  if (target === input || target.startsWith(resolveRealPath(inbox) + sep)) throw new Error("Separate feed directory required");
  const lock = target + ".refresh-lock";
  await mkdir(lock, { mode: 0o700 });
  try {
    const current = await readFile(target, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    const previous = current === undefined ? undefined : JSON.parse(current);
    if (current !== undefined && !Number.isFinite(Date.parse(previous?.generated_at))) throw new Error("Invalid feed");
    const result = await importFeed(cwd, source, target, approved, {
      digest, names, previous: previous?.generated_at, previousHash: previous?.source_sha256,
    });
    const feed_sha256 = createHash("sha256").update(await readFile(target)).digest("hex");
    return { status: "promoted", ...result, feed_sha256 };
  } finally {
    await rmdir(lock);
  }
}

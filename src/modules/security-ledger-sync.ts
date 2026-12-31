/**
 * Copies the gate's ledger records from pull request comments into the repository (ARC-068, architecture D9
 * of features/security-review-enforcement). It makes no network request: the caller fetches the comments and
 * passes them as a file. It writes record files and the generated index under the ledger folder, nothing else.
 *
 * The file is whatever the caller made it. The command checks what a comment says, not that GitHub served it,
 * so the ledger stays a log and is never evidence.
 */
import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { checkoutRoot } from "./security-import.js";
import { ledgerDir, ledgerIndex, ledgerIndexPath, recordPath, serialize, validateRecord, type LedgerRecord } from "./security-ledger.js";

/** The account GitHub Actions posts under with a workflow's own token. Brackets cannot appear in a person's login. */
export const ledgerAuthor = "github-actions[bot]";
export const ledgerMarker = "<!-- arcane-security-review -->";
const limit = 32 * 1024 * 1024;

/** A stop with fixed wording that quotes no input. */
export class SyncStopped extends Error {}

export interface Skipped { comment: number; pr: number | null; reason: string }
export interface SyncResult {
  written: string[];
  present: number;
  superseded: number;
  skipped: Skipped[];
  index: "written" | "unchanged";
}

/** The record inside a comment body, or null when the body is anything but the marker and one fenced block. */
function fenced(body: string): string | null {
  const match = /^<!-- arcane-security-review -->\n```json\n([^]*\n)```\s*$/.exec(body.replaceAll("\r\n", "\n"));
  return match ? match[1] : null;
}

/**
 * Whether a folder under the checkout exists. Every part of its path that exists must be a real folder: a link
 * anywhere on the way would let the sync write outside the checkout.
 */
async function plainDirectory(root: string, path: string): Promise<boolean> {
  let current = root;
  for (const part of path.split("/").filter(Boolean)) {
    current = join(current, part);
    const entry = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!entry) return false;
    if (!entry.isDirectory()) throw new SyncStopped("The ledger folder is not a plain folder");
  }
  return true;
}

/** Every record already in the ledger, by its path from the checkout root. Anything else there stops the sync. */
async function stored(root: string): Promise<Map<string, LedgerRecord>> {
  const records = new Map<string, LedgerRecord>();
  if (!await plainDirectory(root, ledgerDir)) return records;
  for (const year of await readdir(join(root, ledgerDir), { withFileTypes: true })) {
    if (year.name === "README.md" && year.isFile()) continue;
    if (!/^\d{4}$/.test(year.name) || !year.isDirectory()) throw new SyncStopped("The ledger holds something that is not a record");
    for (const file of await readdir(join(root, ledgerDir, year.name), { withFileTypes: true })) {
      const path = ledgerDir + year.name + "/" + file.name;
      const checked = file.isFile() ? validateRecord(await readFile(join(root, path))) : null;
      if (!checked?.ok || recordPath(checked.record) !== path) throw new SyncStopped("The ledger holds something that is not a record");
      records.set(path, checked.record);
    }
  }
  return records;
}

export async function ledgerSync(cwd: string, comments: string): Promise<SyncResult> {
  const root = await checkoutRoot(cwd);
  let input: unknown;
  try {
    const bytes = await readFile(comments);
    input = bytes.length > limit ? null : JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    input = null;
  }
  if (!Array.isArray(input)) throw new SyncStopped("The comments file could not be read as a JSON list");

  const records = await stored(root);
  const have = new Map([...records.values()].map(record => [record.pr + ":" + record.binding, record]));
  const skipped: Skipped[] = [];
  // One review can be recorded more than once for the same pull request and binding, when a run is repeated.
  // The latest is the one the gate decided on.
  const chosen = new Map<string, LedgerRecord>();
  let superseded = 0;
  input.forEach((entry: unknown, comment) => {
    const item = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
    const pr = Number.isSafeInteger(item.pr) && (item.pr as number) > 0 ? item.pr as number : null;
    const skip = (reason: string) => { skipped.push({ comment, pr, reason }); };
    if (pr === null) return skip("no pull request number");
    if (item.author !== ledgerAuthor) return skip("not written by the Actions bot");
    const text = typeof item.body === "string" ? fenced(item.body) : null;
    if (text === null) return skip("not a marked record and nothing else");
    const checked = validateRecord(text);
    if (!checked.ok) return skip("invalid record: " + checked.reason);
    if (checked.record.pr !== pr) return skip("the record names another pull request");
    const key = pr + ":" + checked.record.binding;
    const before = chosen.get(key);
    if (before) superseded += 1;
    if (!before || before.reviewed_at < checked.record.reviewed_at) chosen.set(key, checked.record);
  });

  const written: string[] = [];
  let present = 0;
  for (const [key, record] of [...chosen].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const existing = have.get(key);
    if (existing) {
      // A record in the ledger is never rewritten: a changed record takes a full review (ARC-068).
      if (serialize(existing) === serialize(record)) present += 1;
      else skipped.push({ comment: -1, pr: record.pr, reason: "already recorded with other values" });
      continue;
    }
    const path = recordPath(record);
    if (records.has(path)) {
      skipped.push({ comment: -1, pr: record.pr, reason: "another record already has this name" });
      continue;
    }
    await mkdir(dirname(join(root, path)), { recursive: true });
    await plainDirectory(root, dirname(path));
    await writeFile(join(root, path), serialize(record), { flag: "wx" });
    records.set(path, record);
    written.push(path);
  }

  const text = ledgerIndex([...records.values()]);
  const current = await readFile(join(root, ledgerIndexPath), "utf8").catch(() => null);
  let index: SyncResult["index"] = "unchanged";
  if (current !== text && (records.size > 0 || current !== null)) {
    await mkdir(join(root, ledgerDir), { recursive: true });
    await plainDirectory(root, ledgerDir);
    const entry = await lstat(join(root, ledgerIndexPath)).catch(() => null);
    if (entry && !entry.isFile()) throw new SyncStopped("The ledger folder is not a plain folder");
    await writeFile(join(root, ledgerIndexPath), text);
    index = "written";
  }
  return { written, present, superseded, skipped, index };
}

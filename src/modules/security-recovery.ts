/**
 * Protected recovery records. This storage layer does not scan inputs or
 * establish that a binding is trustworthy or that reported findings are
 * exhaustive. A fabricated clean report can pass its structural checks.
 * Coordinated checks additionally require producer verification and a live reservation.
 */
import { constants } from "node:fs";
import { link, lstat, open, unlink } from "node:fs/promises";
import { createHash, randomUUID, type KeyObject } from "node:crypto";
import { verifyRecoveryAttestation } from "./security-recovery-auth.js";
import { isAbsolute, join, sep } from "node:path";
import { resolveRealPath } from "./real-path.js";

const digest = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HASH = /^[0-9a-f]{64}$/;
const MAX_RECORD = 10_000_000;

type Intent = { version: 1; id: string; binding: string | null };
type Receipt = { version: 1; binding: string; ids: string[]; outcome: "checked" | "findings"; report: string; baseline: string };
type RecoveryLocation = { root: string; store: string };

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).sort().join("\0") === [...keys].sort().join("\0");
}
function validIntent(value: unknown): value is Intent {
  return exact(value, ["version", "id", "binding"]) && value.version === 1
    && typeof value.id === "string" && ID.test(value.id)
    && (value.binding === null || (typeof value.binding === "string" && HASH.test(value.binding)));
}
export function validReceipt(value: unknown): value is Receipt {
  if (!exact(value, ["version", "binding", "ids", "outcome", "report", "baseline"]) || !Array.isArray(value.ids)) return false;
  const ids: unknown[] = value.ids;
  return value.version === 1 && typeof value.binding === "string" && HASH.test(value.binding)
    && ids.length > 0 && ids.every(id => typeof id === "string" && ID.test(id))
    && new Set(ids).size === ids.length && ids.every((id, i) => i === 0 || String(ids[i - 1]) < String(id))
    && (value.outcome === "checked" || value.outcome === "findings")
    && typeof value.report === "string" && HASH.test(value.report)
    && typeof value.baseline === "string" && HASH.test(value.baseline);
}
function storePath(store: string, file: string) {
  if (!isAbsolute(store)) throw new Error("Protected store must be absolute");
  return join(store, file);
}
async function protectedStore(location: RecoveryLocation) {
  if (!isAbsolute(location.root) || !isAbsolute(location.store)) throw new Error("Protected store must be absolute");
  const root = resolveRealPath(location.root);
  const store = resolveRealPath(location.store);
  if (store === root || store.startsWith(root + sep) || !(await lstat(root)).isDirectory() || !(await lstat(store)).isDirectory()) {
    throw new Error("Protected store must be outside the checkout");
  }
  return store;
}
async function syncDirectory(dir: string) {
  const handle = await open(dir, constants.O_RDONLY);
  try { await handle.sync(); } finally { await handle.close(); }
}
async function readRegular(path: string): Promise<Buffer> {
  if (typeof constants.O_NOFOLLOW !== "number" || typeof constants.O_NONBLOCK !== "number") throw new Error("Safe file reads unavailable");
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_RECORD) throw new Error("Invalid protected record");
    const bytes = await handle.readFile();
    await handle.sync();
    return bytes;
  } finally { await handle.close(); }
}
async function immutable(store: string, name: string, bytes: Buffer) {
  if (bytes.length > MAX_RECORD) throw new Error("Protected record too large");
  const destination = storePath(store, name);
  if (!(await lstat(store)).isDirectory()) throw new Error("Invalid protected store");
  const temp = storePath(store, ".recovery-" + randomUUID());
  try {
    const handle = await open(temp, "wx", 0o600);
    try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
    try { await link(temp, destination); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !(await readRegular(destination)).equals(bytes)) throw error;
    }
    await syncDirectory(store);
  } finally { await unlink(temp).catch(() => undefined); }
}
function parse(bytes: Buffer): unknown {
  const value: unknown = JSON.parse(bytes.toString("utf8"));
  if (!Buffer.from(JSON.stringify(value)).equals(bytes)) throw new Error("Noncanonical protected record");
  return value;
}
const NODE_LOCKS = ["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"];
export function validEvidence(value: unknown, binding: string, outcome: "checked" | "findings", historyOnly = false): string[] | undefined {
  if (!exact(value, ["version", "binding", "scope", "snapshot_manifest", "review_bytes", "report"]) || value.version !== 1 || value.binding !== binding
    || !exact(value.scope, ["repository", "branch", "revision", "snapshot", "scanner", "feed", "private", "mcp", "review"])
    || ![value.scope.repository, value.scope.branch, value.scope.revision, value.scope.snapshot, value.scope.scanner, value.scope.feed]
      .every(item => typeof item === "string" && HASH.test(item))
    || ![value.scope.private, value.scope.mcp, value.scope.review].every(item => item === null || (typeof item === "string" && HASH.test(item)))
    || digest(JSON.stringify(value.scope)) !== binding
    || !Array.isArray(value.snapshot_manifest) || value.snapshot_manifest.length === 0
    || digest(JSON.stringify(value.snapshot_manifest)) !== value.scope.snapshot || !value.report
    || typeof value.report !== "object" || Array.isArray(value.report)) return;
  let reviewKeys: string[] = [];
  if (value.scope.review === null) {
    if (value.review_bytes !== null) return;
  } else {
    if (typeof value.review_bytes !== "string") return;
    const bytes = Buffer.from(value.review_bytes, "base64");
    if (bytes.toString("base64") !== value.review_bytes || digest(bytes) !== value.scope.review) return;
    const decoded: unknown = JSON.parse(bytes.toString("utf8"));
    if (!Array.isArray(decoded) || !decoded.every(key => typeof key === "string" && HASH.test(key)) || new Set(decoded).size !== decoded.length) return;
    reviewKeys = decoded;
  }
  const report = value.report as Record<string, unknown>;
  const text = report.text;
  const now = Date.now();
  if (report.mode !== "weekly" || report.status !== outcome || (report.weekly_pending !== undefined && report.weekly_pending !== false)
    || typeof report.revision !== "string" || !HASH.test(report.revision) || report.git_revision !== value.scope.revision || report.feed_digest !== value.scope.feed
    || (report.mcp_digest ?? null) !== value.scope.mcp || (report.private_digest ?? null) !== value.scope.private
    || (report.review_digest ?? null) !== value.scope.review
    || typeof report.checked_at !== "string" || typeof report.feed_at !== "string"
    || !Number.isFinite(Date.parse(report.checked_at)) || !Number.isFinite(Date.parse(report.feed_at))
    || now - Date.parse(report.checked_at) < 0 || now - Date.parse(report.checked_at) >= (historyOnly ? 7 : 1) * 86_400_000
    || now - Date.parse(report.feed_at) < 0 || (!historyOnly && now - Date.parse(report.feed_at) >= 86_400_000)
    || Date.parse(report.checked_at) - Date.parse(report.feed_at) < 0 || Date.parse(report.checked_at) - Date.parse(report.feed_at) >= 86_400_000
    || report.failed !== 0 || report.unlocked !== 0
    || report.toolGaps !== 0 || !Array.isArray(report.roots) || report.roots.length === 0
    || report.audited !== report.roots.length || !report.roots.every(root => root && typeof root.root === "string" && root.status === "audited"
      && Number.isSafeInteger(root.packages) && root.packages >= 0)
    || new Set(report.roots.map(root => root.root)).size !== report.roots.length
    || !Array.isArray(report.tools) || !report.tools.every(tool => tool && tool.status === "audited")
    || !Array.isArray(report.inputs) || report.inputs.length === 0
    || !report.inputs.every(input => input && typeof input.file === "string" && typeof input.digest === "string" && HASH.test(input.digest))
    || new Set(report.inputs.map(input => input.file)).size !== report.inputs.length
    || !value.snapshot_manifest.every(item => exact(item, ["file", "digest"]) && typeof item.file === "string" && item.file.length > 0
      && !item.file.startsWith("/") && !item.file.includes("\\") && !item.file.split("/").some(part => !part || part === "." || part === "..")
      && typeof item.digest === "string" && HASH.test(item.digest))
    || new Set(value.snapshot_manifest.map(item => item.file)).size !== value.snapshot_manifest.length
    || !report.inputs.every(input => (value.snapshot_manifest as { file: string; digest: string }[])
      .some(item => item.file === input.file && item.digest === input.digest))
    || !value.snapshot_manifest.every(item => {
      const name = item.file.split("/").pop();
      return !name || !["package.json", ".mcp.json", "mcp.json", ...NODE_LOCKS].includes(name)
        || (report.inputs as { file: string; digest: string }[]).some(input => input.file === item.file && input.digest === item.digest);
    })
    || !report.roots.every(root => {
      const prefix = root.root === "." ? "" : root.root + "/";
      const inputs = report.inputs as { file: string }[];
      const locks = inputs.filter(input => NODE_LOCKS.some(lock => input.file === prefix + lock));
      return inputs.some(input => input.file === prefix + "package.json")
        && locks.length === 1 && (locks[0].file === prefix + "package-lock.json" || locks[0].file === prefix + "npm-shrinkwrap.json");
    }) || !report.inputs.every(input => {
      const parts = input.file.split("/");
      const name = parts.pop();
      if (name !== "package.json" && (!name || !NODE_LOCKS.includes(name))) return true;
      const dir = parts.length ? parts.join("/") : ".";
      return (report.roots as { root: string }[]).some(root => root.root === dir);
    }) || !Array.isArray(report.advisories) || !report.advisories.every(item => item && typeof item.id === "string" && item.id.length > 0
      && Array.isArray(item.hits) && item.hits.length > 0)
    || !text || typeof text !== "object" || Array.isArray(text)) return;
  const scan = text as Record<string, unknown>;
  const manifest = value.snapshot_manifest as { file: string; digest: string }[];
  const validFinding = (f: unknown) => {
    if (!exact(f, ["kind", "id", "file", "line", "fingerprint"]) || (f.kind !== "code" && f.kind !== "secret")
      || typeof f.id !== "string" || !f.id || typeof f.file !== "string" || !Number.isSafeInteger(f.line) || Number(f.line) < 1
      || typeof f.fingerprint !== "string" || !HASH.test(f.fingerprint)) return false;
    const input = manifest.find(item => item.file === f.file);
    return !!input && f.fingerprint === digest(JSON.stringify([{ kind: f.kind, id: f.id, file: f.file, line: f.line }, input.digest]));
  };
  if (scan.failed !== 0 || scan.skipped !== 0 || !Number.isSafeInteger(scan.checked) || Number(scan.checked) < 1
    || !Array.isArray(scan.reviewed) || !Array.isArray(scan.assets)
    || new Set(scan.assets.map(item => item?.file)).size !== scan.assets.length
    || !scan.assets.every(asset => {
      if (!exact(asset, ["file", "fingerprint", "reviewed"]) || asset.reviewed !== true
        || typeof asset.fingerprint !== "string" || !reviewKeys.includes(asset.fingerprint)) return false;
      const entry = manifest.find(item => item.file === asset.file);
      return entry && ["png","jpeg","gif","ico","webp"].some(kind =>
        asset.fingerprint === digest(JSON.stringify([kind, entry.file, entry.digest])));
    })
    || Number(scan.checked) + scan.assets.length !== value.snapshot_manifest.length || !Array.isArray(scan.findings)
    || !scan.findings.every(validFinding)
    || !scan.reviewed.every(f => validFinding(f) && reviewKeys.includes(f.fingerprint))) return;
  const expected = [...report.advisories.map(item => "dependency:" + digest(JSON.stringify(item))),
    ...scan.findings.map(item => "text:" + digest(JSON.stringify(item)))];
  if ((outcome === "checked") !== (expected.length === 0)) return;
  return expected;
}
export function validBaseline(value: unknown, expected: string[], outcome: "checked" | "findings") {
  return Array.isArray(value) && value.every(item => typeof item === "string" && /^(?:dependency|text):[a-f0-9]{64}$/.test(item))
    && new Set(value).size === value.length && value.length === new Set(expected).size && expected.every(item => value.includes(item))
    && (outcome !== "checked" || value.length === 0);
}

/** Record an immutable request; null represents a scope that cannot be recovered automatically. */
export async function recordRecoveryIntent(location: RecoveryLocation, intent: Intent) {
  if (!validIntent(intent)) throw new Error("Invalid recovery intent");
  const store = await protectedStore(location);
  await immutable(store, `intent-${intent.id}.json`, Buffer.from(JSON.stringify(intent)));
}

/** Read one local intent without exposing protected file paths. */
export async function readRecoveryIntent(location: RecoveryLocation, id: string) {
  if (!ID.test(id)) throw new Error("Invalid recovery intent reference");
  const store = await protectedStore(location);
  const intent = parse(await readRegular(storePath(store, `intent-${id}.json`)));
  if (!validIntent(intent) || intent.id !== id) throw new Error("Invalid recovery intent");
  await syncDirectory(store);
  return intent;
}

/**
 * Persist immutable evidence and a receipt only after a caller has verified the
 * complete scan, protected inputs, and exclusive lock. This does not delete
 * intents or reconcile a local cache.
 */
export async function recordRecoveryReceipt(location: RecoveryLocation, input: {
  binding: string; ids: string[]; outcome: "checked" | "findings"; report: Buffer; baseline: Buffer;
}) {
  const store = await protectedStore(location);
  const ids = [...input.ids].sort();
  const report = digest(input.report);
  const baseline = digest(input.baseline);
  const receipt: Receipt = { version: 1, binding: input.binding, ids, outcome: input.outcome, report, baseline };
  if (!validReceipt(receipt)) throw new Error("Invalid recovery receipt");
  for (const id of ids) {
    const intent = parse(await readRegular(storePath(store, `intent-${id}.json`)));
    if (!validIntent(intent) || intent.id !== id || intent.binding !== input.binding) throw new Error("Unmatched recovery intent");
  }
  const data = parse(input.report);
  const expected = validEvidence(data, input.binding, input.outcome);
  if (!expected || !validBaseline(parse(input.baseline), expected, input.outcome)) throw new Error("Invalid recovery evidence");
  await immutable(store, `report-${report}.json`, input.report);
  await immutable(store, `baseline-${baseline}.json`, input.baseline);
  const bytes = Buffer.from(JSON.stringify(receipt));
  const receiptId = digest(bytes);
  await immutable(store, `receipt-${receiptId}.json`, bytes);
  return receiptId;
}

/** Validate a receipt and its immutable evidence before using it for reconciliation. */
export async function readRecoveryReceipt(location: RecoveryLocation, receiptId: string) {
  if (!HASH.test(receiptId)) throw new Error("Invalid recovery receipt reference");
  const store = await protectedStore(location);
  const bytes = await readRegular(storePath(store, `receipt-${receiptId}.json`));
  if (digest(bytes) !== receiptId) throw new Error("Recovery receipt changed");
  const receipt = parse(bytes);
  if (!validReceipt(receipt)) throw new Error("Invalid recovery receipt");
  const report = await readRegular(storePath(store, `report-${receipt.report}.json`));
  const baseline = await readRegular(storePath(store, `baseline-${receipt.baseline}.json`));
  if (digest(report) !== receipt.report || digest(baseline) !== receipt.baseline) throw new Error("Recovery evidence changed");
  const data = parse(report);
  const expected = validEvidence(data, receipt.binding, receipt.outcome);
  if (!expected || !validBaseline(parse(baseline), expected, receipt.outcome)) throw new Error("Invalid recovery evidence");
  await syncDirectory(store);
  const envelope = data as { report: { advisories: unknown[]; text: { findings: { kind: string }[] } } };
  return { ...receipt, counts: { advisories: envelope.report.advisories.length,
    code: envelope.report.text.findings.filter(f => f.kind === "code").length,
    secrets: envelope.report.text.findings.filter(f => f.kind === "secret").length } };
}

/**
 * Check whether a protected receipt matches a second home's local intent.
 * This assessment deliberately does not delete a marker or update startup
 * state: a trusted capture adapter and findings-preserving integration are
 * still required before automatic reconciliation can be enabled.
 */
export async function assessRecoveryReconciliation(input: {
  local: RecoveryLocation; shared: RecoveryLocation; id: string; binding: string; receipt: string;
}) {
  if (!HASH.test(input.binding)) throw new Error("Invalid reconciliation binding");
  const intent = await readRecoveryIntent(input.local, input.id);
  if (intent.binding !== input.binding) throw new Error("Unmatched local intent");
  const receipt = await readRecoveryReceipt(input.shared, input.receipt);
  if (receipt.binding !== input.binding || !receipt.ids.includes(input.id)) throw new Error("Unmatched recovery receipt");
  return { id: input.id, binding: input.binding, outcome: receipt.outcome, counts: receipt.counts, pending: true as const };
}

/**
 * Persist a sanitized local assessment before any future reconciliation.
 * This deliberately leaves the intent untouched: startup has no reader for
 * this record yet, and clearing the intent would hide findings.
 */
export async function stageRecoveryReconciliation(input: {
  local: RecoveryLocation; shared: RecoveryLocation; id: string; binding: string; receipt: string;
}) {
  const assessment = await assessRecoveryReconciliation(input);
  const store = await protectedStore(input.local);
  const record = { version: 1, id: assessment.id, binding: assessment.binding, receipt: input.receipt,
    outcome: assessment.outcome, counts: assessment.counts };
  await immutable(store, `resolution-${assessment.id}-${input.receipt}.json`, Buffer.from(JSON.stringify(record)));
  return assessment;
}

/**
 * Authenticate the receipt reference before assessing a cross-home intent.
 * The key and generation must come from a trusted coordinator, independently
 * of this writable store. This does not fence a writer or clear a marker.
 */
export async function assessAuthenticatedRecovery(input: {
  local: RecoveryLocation; shared: RecoveryLocation; id: string; binding: string; receipt: string;
  generation: number; publicKey: KeyObject; attestation: unknown;
}) {
  if (!verifyRecoveryAttestation(input.attestation, input)) throw new Error("Untrusted recovery producer");
  return assessRecoveryReconciliation(input);
}

import { takeoverPolicy, takeoverState, type TakeoverPolicy } from "./security-takeover.js";
import { createHash, createPublicKey, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { lstat, readFile } from "node:fs/promises";
import { closeSync, lstatSync, openSync } from "node:fs";
import { dirname, isAbsolute, sep } from "node:path";
import { createRequire } from "node:module";
import { resolveRealPath } from "./real-path.js";
import { validBaseline, validEvidence, validReceipt } from "./security-recovery.js";
import { verifyRecoveryAttestation, type RecoveryAttestation } from "./security-recovery-auth.js";

export const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const hash = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const maxBytes = 24_000_000;
export interface Config {
  takeover?: TakeoverPolicy;
  repository: string; branch: string; publicKey: string; reader: string;
  writer?: string; privateKey?: string; url?: string; database?: string; port?: number;
}
export interface Ticket { binding: string; generation: number; nonce: string; ids: string[] }
export interface Bundle {
  ticket: Ticket; report: string; baseline: string; outcome: "checked" | "findings"; signature: RecoveryAttestation;
}
export function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid recovery state");
}

// Load SQLite only for explicitly configured recovery. The ordinary CLI still supports Node 18.
export function openDatabase(path: string) {
  requireValid(Number(process.versions.node.split(".")[0]) >= 24 && isAbsolute(path) && resolveRealPath(path) === path);
  const parent = lstatSync(dirname(path));
  requireValid(parent.isDirectory() && parent.uid === process.getuid?.() && !(parent.mode & 0o077));
  try { closeSync(openSync(path, "wx", 0o600)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  const file = lstatSync(path);
  requireValid(file.isFile() && file.nlink === 1 && file.uid === process.getuid?.() && !(file.mode & 0o077));
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
  return new DatabaseSync(path);
}
export async function recoveryConfig(path: string, root: string): Promise<Config> {
  const stat = await lstat(path);
  const real = resolveRealPath(path);
  requireValid(isAbsolute(path) && real !== root && !real.startsWith(root + sep) && stat.isFile()
    && stat.size < 65536 && stat.uid === process.getuid?.() && !(stat.mode & 0o077));
  const config: Config = JSON.parse(await readFile(real, "utf8"));
  requireValid(typeof config.repository === "string" && config.repository.trim() && typeof config.branch === "string" && config.branch.trim()
    && typeof config.publicKey === "string" && createPublicKey(config.publicKey).export({ type: "spki", format: "pem" }).toString().trim() === config.publicKey.trim()
    && createPublicKey(config.publicKey).asymmetricKeyType === "ed25519"
    && typeof config.reader === "string" && hash.test(config.reader)
    && (config.writer === undefined || (typeof config.writer === "string" && hash.test(config.writer) && config.writer !== config.reader)));
  if (config.database !== undefined) requireValid(typeof config.database === "string" && !resolveRealPath(config.database).startsWith(root + sep));
  return config;
}

export function reference(ticket: Ticket, report: string, baseline: string, outcome: Bundle["outcome"]) {
  const receipt = { version: 1, binding: ticket.binding, ids: ticket.ids, outcome, report: sha(report), baseline: sha(baseline) };
  requireValid(validReceipt(receipt) && typeof ticket.nonce === "string" && uuid.test(ticket.nonce));
  return sha(JSON.stringify([ticket.nonce, receipt]));
}

// Daily checks use a fresh advisory feed. A historical source result may be
// displayed for one week, but may never resolve even one interrupted request.
export function sourceKey(scope: Record<string, unknown>) {
  return sha(JSON.stringify({ ...scope, feed: null }));
}

export function verifyBundle(config: Config, bundle: Bundle, binding: string, generation: number, historyKey?: string) {
  const { ticket, report, baseline, signature, outcome } = bundle;
  requireValid(ticket.binding === binding && ticket.generation === generation && typeof report === "string" && typeof baseline === "string");
  const receipt = reference(ticket, report, baseline, outcome);
  requireValid(verifyRecoveryAttestation(signature, { receipt, binding, generation, publicKey: createPublicKey(config.publicKey) }));
  const data = JSON.parse(report);
  const expected = validEvidence(data, binding, outcome, historyKey !== undefined);
  if (historyKey !== undefined) requireValid(sourceKey(data.scope) === historyKey);
  requireValid(expected && validBaseline(JSON.parse(baseline), expected, outcome)
    && data.scope.repository === sha(config.repository) && data.scope.branch === sha(config.branch));
  return { checkedAt: data.report.checked_at as string, keys: expected,
    counts: { advisories: data.report.advisories.length as number,
      code: data.report.text.findings.filter((f: { kind: string }) => f.kind === "code").length as number,
      secrets: data.report.text.findings.filter((f: { kind: string }) => f.kind === "secret").length as number } };
}

function validObservations(keys: unknown): keys is string[] {
  return Array.isArray(keys) && keys.every(key => typeof key === "string" && /^(advisory|code|secret):[a-f0-9]{64}$/.test(key));
}
type Operation = "claim" | "heartbeat" | "observe" | "register" | "begin" | "publish" | "status";
type Request = { operation: "poll" } | { monitored?: boolean; generation?: number; observations?: string[]; ticket?: Ticket; sourceKey?: string; operation: Operation; id?: string; binding: string; bundle?: Bundle }
export async function requestRecovery(config: Config, request: Request) {
  const url = new URL(config.url ?? "");
  requireValid(!url.username && !url.password && !url.search && !url.hash &&
    (url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1")));
  const token = request.operation === "status" ? config.reader : config.writer;
  requireValid(token);
  const response = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
    headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify(request) });
  requireValid(response.ok && response.body);
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) { await reader.cancel(); throw new Error("Recovery response too large"); }
    chunks.push(Buffer.from(value));
  }
  const data = JSON.parse(Buffer.concat(chunks).toString());
  if (request.operation === "status") requireValid(validObservations(data.observations));
  return data as { interval?: number; binding?: string; exhausted?: boolean; pending: boolean; observations: string[]; ticket?: Ticket; result?: Bundle; generation: number };
}

// One database per repository/branch. No process owns a lease outside this transaction.
// A new begin supersedes the old ticket. Old workers can never write the shared result.
export function coordinator(config: Config) {
  requireValid(config.database && config.writer && !config.privateKey);
  const policy = takeoverPolicy(config.takeover);
  const db = openDatabase(config.database);
  const takeover = takeoverState(db, policy);
  db.exec(`PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY, binding TEXT NOT NULL, resolved INTEGER);
    CREATE TABLE IF NOT EXISTS observations(id TEXT PRIMARY KEY, keys TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS results(binding TEXT PRIMARY KEY, generation INTEGER, result TEXT);
    CREATE TABLE IF NOT EXISTS history(source TEXT PRIMARY KEY, binding TEXT);
    CREATE TABLE IF NOT EXISTS control(id INTEGER PRIMARY KEY, project TEXT, generation INTEGER, reservation TEXT);`);
  const project = sha(JSON.stringify([config.repository, config.branch, config.publicKey]));
  db.prepare("INSERT OR IGNORE INTO control VALUES(1,?,0,NULL)").run(project);
  function transaction(input: Request) {
    const state = db.prepare("SELECT * FROM control WHERE id=1").get()!;
    requireValid(state.project === project);
    const current: Ticket | undefined = state.reservation ? JSON.parse(String(state.reservation)) : undefined;
    if (input.operation === "poll") return takeover.inspect(current);
    const { operation, id, binding, bundle } = input;
    requireValid(typeof binding === "string" && hash.test(binding));
    if (operation === "heartbeat") {
      requireValid(policy && current && current.binding === binding && state.reservation === JSON.stringify(input.ticket));
      takeover.renew(current.generation);
      return {};
    }
    if (operation === "register" || operation === "begin" || operation === "claim") {
      if (operation === "claim") {
        const offer = takeover.inspect(current);
        if (offer.binding !== binding || offer.generation !== input.generation || offer.exhausted) return {};
      }
      requireValid(typeof id === "string" && uuid.test(id));
      const inserted = db.prepare("INSERT OR IGNORE INTO attempts VALUES(?,?,NULL)").run(id, binding);
      requireValid(db.prepare("SELECT binding FROM attempts WHERE id=?").get(id)?.binding === binding);
      if (operation === "register") return {};
      requireValid(inserted.changes === 1);
      const ids = db.prepare("SELECT id FROM attempts WHERE binding=? ORDER BY id").all(binding).map(row => String(row.id));
      const ticket = { binding, generation: Number(state.generation) + 1, nonce: randomUUID(), ids };
      requireValid(Number.isSafeInteger(ticket.generation));
      db.prepare("UPDATE control SET generation=?,reservation=? WHERE id=1").run(ticket.generation, JSON.stringify(ticket));
      const interval = takeover.start(ticket, operation === "claim" || input.monitored === true, operation === "claim");
      return { ticket, interval };
    }
    if (operation === "observe") {
      // Append once to a pending request. Partial findings can never resolve it.
      requireValid(typeof id === "string" && uuid.test(id) && validObservations(input.observations));
      requireValid(db.prepare("SELECT binding FROM attempts WHERE id=? AND resolved IS NULL").get(id)?.binding === binding);
      requireValid(binding === sha("unknown:" + id) || (input.ticket?.ids.includes(id)
        && input.ticket.binding === binding && state.reservation === JSON.stringify(input.ticket)));
      db.prepare("INSERT INTO observations VALUES(?,?)").run(id, JSON.stringify(input.observations));
      return {};
    }
    if (operation === "publish") {
      requireValid(bundle && state.reservation === JSON.stringify(bundle.ticket));
      verifyBundle(config, bundle, binding, Number(state.generation));
      const resolve = db.prepare("UPDATE attempts SET resolved=? WHERE id=? AND binding=?");
      for (const covered of bundle.ticket.ids) requireValid(resolve.run(bundle.ticket.generation, covered, binding).changes === 1);
      db.exec("DELETE FROM observations WHERE id IN (SELECT id FROM attempts WHERE resolved IS NOT NULL)");
      db.prepare("INSERT OR REPLACE INTO results VALUES(?,?,?)").run(binding, bundle.ticket.generation, JSON.stringify(bundle));
      db.prepare("INSERT OR REPLACE INTO history VALUES(?,?)").run(sourceKey(JSON.parse(bundle.report).scope), binding);
      db.exec("UPDATE control SET reservation=NULL WHERE id=1; DELETE FROM heartbeat; DELETE FROM replacements WHERE id IN (SELECT id FROM attempts WHERE resolved IS NOT NULL)");
      return {};
    }
    requireValid(operation === "status");
    const pending = !!db.prepare("SELECT 1 FROM attempts WHERE resolved IS NULL LIMIT 1").get();
    const latest = !pending && typeof input.sourceKey === "string"
      ? db.prepare("SELECT binding FROM history WHERE source=?").get(input.sourceKey) : undefined;
    const stored = db.prepare("SELECT * FROM results WHERE binding=?").get(latest?.binding ?? binding);
    const result: Bundle | undefined = stored ? JSON.parse(String(stored.result)) : undefined;
    const observations = new Set<string>();
    for (const row of db.prepare("SELECT keys FROM observations").iterate()) {
      const keys: unknown = JSON.parse(String(row.keys));
      requireValid(validObservations(keys));
      for (const key of keys) observations.add(key);
    }
    return { generation: stored?.generation ?? 0, pending, result, observations: [...observations] };
  }
  const server = createServer((req, res) => {
    void (async () => {
    res.setHeader("cache-control", "no-store");
    try {
      requireValid(req.method === "POST" && req.url === "/" && req.headers["content-type"] === "application/json");
      const token = req.headers.authorization;
      const producer = token === "Bearer " + config.writer;
      requireValid(producer || token === "Bearer " + config.reader);
      let size = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        size += chunk.length;
        requireValid(size <= maxBytes);
        chunks.push(chunk);
      }
      const input: Request = JSON.parse(Buffer.concat(chunks).toString());
      requireValid(producer || input.operation === "status");
      db.exec("BEGIN IMMEDIATE");
      try {
        const response = JSON.stringify(transaction(input));
        requireValid(Buffer.byteLength(response) <= maxBytes);
        db.exec("COMMIT");
        res.end(response);
      } catch (error) { db.exec("ROLLBACK"); throw error; }
    } catch { res.writeHead(409).end(); }
    })();
  });
  server.on("close", () => db.close());
  return server;
}

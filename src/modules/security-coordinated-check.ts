import { createPrivateKey, createPublicKey } from "node:crypto";
import { mkdir, readdir, lstat, rm } from "node:fs/promises";
import { join } from "node:path";
import { packageJson } from "../package-info.js";
import { runGit } from "./git.js";
import { captureRecoverySnapshot, currentRecoveryScope, scanRecoverySnapshot } from "./security-snapshot.js";
import { signRecoveryAttestation } from "./security-recovery-auth.js";
import { readRecoveryIntent, recordRecoveryIntent } from "./security-recovery.js";
import { recoveryConfig, requestRecovery, reference, verifyBundle, requireValid, sha, sourceKey, type Config, type Ticket } from "./security-coordinator.js";
import type { CheckOptions } from "./security-check.js";

export interface Replacement {
  id: ReturnType<typeof import("node:crypto").randomUUID>;
  ticket: Ticket;
  config: Config;
}

export async function recoverySource(root: string, options: CheckOptions, config: Config) {
  requireValid(config.url && options.feedDigest);
  const revision = (await runGit(root, ["rev-parse", "--verify", "HEAD"], { localObjectsOnly: true })).stdout.trim();
  return { ...options, sourceRoot: root, repository: config.repository, branch: config.branch,
    scannerVersion: "weekly-v1/" + packageJson.version, revision, feedDigest: options.feedDigest };
}

export function heartbeat(config: Config, ticket: Ticket, interval: number, signal: AbortSignal) {
  requireValid(Number.isInteger(interval) && interval >= 1 && interval <= 28800);
  let sending = false;
  const timer = setInterval(() => {
    if (sending) return;
    sending = true;
    // Publication still checks the reservation after a lost check-in.
    void requestRecovery(config, { operation: "heartbeat", binding: ticket.binding, ticket })
      .catch(() => undefined).finally(() => { sending = false; });
  }, interval * 1000);
  timer.unref();
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
}

export async function prepareCoordinatedCheck(root: string, store: string, dir: string, options: CheckOptions,
  own?: string, refused = false, lifetime?: AbortSignal, replacement?: Replacement) {
  const config = replacement?.config ?? await recoveryConfig(options.recovery!, root);
  const source = await recoverySource(root, options, config);
  const local = { root, store: dir + ".bindings" };
  await mkdir(local.store, { recursive: true, mode: 0o700 });
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const prepared = await currentRecoveryScope(source).catch(() => undefined);
  const binding = prepared?.binding ?? sha("unknown:" + own);
  if (replacement) requireValid(own === replacement.id && binding === replacement.ticket.binding && !refused);
  if (own) {
    if (!replacement) await recordRecoveryIntent(local, {version: 1, id: own, binding: prepared?.binding ?? null});
    if (!config.writer || !config.privateKey) throw new Error("Weekly producer not configured");
    // A refused writer must never start a generation or supersede the holder.
    if (refused || !prepared) await requestRecovery(config, {operation: "register", id: own, binding});
  }
  if (refused || !prepared) {
    return async (_weeklyKeys?: string[], observations: string[] = []) => {
      if (own && observations.length) await requestRecovery(config, {operation: "observe", binding, id: own, observations});
      const status = await requestRecovery(config, {operation: "status", binding});
      return {pending: true, observations: status.observations, covered: [] as string[], proof: undefined, stamps: undefined, bundle: undefined};
    };
  }
  const matches: string[] = [];
  for (const id of await readdir(dir)) {
    if (id === own) continue;
    // Never assign today's scope to a marker left by an earlier client or failed capture.
    const intent = await readRecoveryIntent(local, id).catch(() => undefined);
    if (!intent?.binding) continue;
    if (config.writer) await requestRecovery(config, { operation: "register", id, binding: intent.binding });
    if (intent.binding === binding) matches.push(id);
  }
  let ticket: Ticket | undefined;
  if (own) {
    matches.push(own);
    if (replacement) ticket = replacement.ticket;
    else {
      const started = await requestRecovery(config, { operation: "begin", id: own, binding, monitored: !!lifetime });
      ticket = started.ticket;
      if (ticket && started.interval !== undefined && lifetime) heartbeat(config, ticket, started.interval, lifetime);
    }
    requireValid(ticket && ticket.binding === binding && ticket.ids.includes(own));
  }
  return async (weeklyKeys?: string[], observations: string[] = []) => {
    if (ticket && observations.length) await requestRecovery(config, {operation: "observe", binding, id: own, observations, ticket});
    if (ticket && weeklyKeys) {
      // Only the protected producer scans and signs. The coordinator accepts exactly
      // the IDs selected before capture. No client can replace its current pointer.
      const scratch = join(store, ".recovery-scratch");
      await mkdir(scratch, { recursive: true, mode: 0o700 });
      const stat = await lstat(scratch);
      requireValid(stat.isDirectory() && stat.uid === process.getuid?.() && !(stat.mode & 0o077));
      // This directory belongs to this local store's exclusive writer. A process
      // killed during capture can leave a private copy until the next attempt.
      for (const name of await readdir(scratch)) {
        if (/^arcane-security-snapshot-[A-Za-z0-9]{6}$/.test(name)) await rm(join(scratch, name), { recursive: true, force: true });
      }
      const captured = await captureRecoverySnapshot(root, scratch);
      const scan = await scanRecoverySnapshot({ ...source, snapshotRoot: captured.root }).finally(captured.cleanup);
      const report = scan.report.toString(), baseline = scan.baseline.toString(), outcome = scan.outcome;
      const keys: string[] = JSON.parse(baseline);
      requireValid(scan.binding === binding && keys.length === new Set(weeklyKeys).size && weeklyKeys.every(key => keys.includes(key)));
      const receipt = reference(ticket, report, baseline, outcome);
      const signature = signRecoveryAttestation({ receipt, binding, generation: ticket.generation,
        privateKey: createPrivateKey(config.privateKey!), publicKey: createPublicKey(config.publicKey) });
      await requestRecovery(config, {operation: "publish", binding, bundle: { ticket, report, baseline, outcome, signature }});
    }
    const history = !own && !(await readdir(dir)).length ? sourceKey(prepared.scope) : undefined;
    const status = await requestRecovery(config, {operation: "status", binding, sourceKey: history});
    requireValid(typeof status.pending === "boolean");
    if (!status.result || (own && !weeklyKeys)) return { pending: true, observations: status.observations, covered: [] as string[] };
    const returned = status.result.ticket.binding;
    const historical = returned !== binding;
    if (historical) requireValid(history && !status.pending);
    const proof = verifyBundle(config, status.result, returned, status.generation, historical ? history : undefined);
    const current = await currentRecoveryScope(source);
    requireValid(current.binding === binding);
    const covered = historical ? [] : matches.filter(id => status.result!.ticket.ids.includes(id));
    const pending = status.pending || (await readdir(dir)).some(id => !covered.includes(id));
    return { pending, observations: status.observations, covered, proof, stamps: current.stamps, bundle: status.result };
  };
}

import { createPrivateKey, createPublicKey, randomUUID } from "node:crypto";
import { mkdir, readdir } from "node:fs/promises";
import { isAbsolute, join, sep } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { resolveRealPath } from "./real-path.js";
import { checkSecurity, type CheckOptions } from "./security-check.js";
import { heartbeat, recoverySource } from "./security-coordinated-check.js";
import { openDatabase, recoveryConfig, requestRecovery, requireValid } from "./security-coordinator.js";
import { currentRecoveryScope } from "./security-snapshot.js";
import { securityLine } from "./security.js";

async function available(store: string) {
  await mkdir(store, { recursive: true, mode: 0o700 });
  if ((await readdir(store)).includes(".security-check.lock")) return false;
  const guard = openDatabase(join(store, ".recovery-lock.sqlite"));
  try { guard.exec("BEGIN EXCLUSIVE"); return true; }
  finally { guard.close(); }
}

// The worker decides what it can scan from its own protected inputs. A poll
// supplies no path, command or credential, and never creates a local marker.
export async function standby(cwd: string, options: CheckOptions, log: (message: string) => void, signal?: AbortSignal) {
  const root = resolveRealPath(cwd);
  requireValid(options.recovery && options.store && options.feed && options.feedDigest);
  const store = resolveRealPath(options.store);
  requireValid(isAbsolute(options.store) && store !== root && !store.startsWith(root + sep));
  const config = await recoveryConfig(options.recovery, root);
  requireValid(config.writer && config.privateKey && config.url
    && createPublicKey(createPrivateKey(config.privateKey)).equals(createPublicKey(config.publicKey)));
  let last = "";
  function report(message: string) {
    if (message !== last) log(message);
    last = message;
  }
  let failures = 0, claimFailures = 0;
  let interval = 1;
  for (; !signal?.aborted; await wait(interval * 1000, undefined, { signal }).catch(() => undefined)) {
    let offer;
    try {
      offer = await requestRecovery(config, { operation: "poll" });
      failures = 0;
    } catch {
      report("Standby cannot reach the coordinator. No replacement started.");
      if (++failures >= 3) throw new Error("Coordinator unavailable");
      continue;
    }
    requireValid(offer.interval && Number.isInteger(offer.interval) && offer.interval > 0 && offer.interval <= 28800);
    interval = offer.interval;
    if (!offer.binding) {
      report("Standby waiting for a stalled weekly scan.");
      continue;
    }
    if (offer.exhausted) {
      report("Weekly replacement limit reached. Review the unfinished scan.");
      continue;
    }
    const prepared = await recoverySource(root, options, config).then(currentRecoveryScope).catch(() => undefined);
    if (!prepared || offer.binding !== prepared.binding) {
      report("Weekly scan still pending. Standby inputs do not match or are unavailable.");
      continue;
    }
    // Advisory preflight only. checkSecurity still takes its own exclusive lock.
    if (!await available(store).catch(() => false)) {
      report("Weekly scan still pending. Standby store is busy or unavailable.");
      continue;
    }
    if (signal?.aborted) return;
    const binding = prepared.binding, id = randomUUID();
    let claim;
    try {
      claim = await requestRecovery(config, { operation: "claim", binding, id, generation: offer.generation });
      claimFailures = 0;
    } catch {
      // A response can disappear after commit. Poll afresh, never replay the claim.
      report("Claim unconfirmed. Waiting for coordinator state.");
      if (++claimFailures >= 3) throw new Error("Claim unavailable");
      continue;
    }
    const { ticket } = claim;
    if (!ticket) continue; // A check-in, manual run or another standby won the race.
    requireValid(ticket.binding === binding && ticket.generation === offer.generation + 1 && ticket.ids.includes(id));
    const lifetime = new AbortController();
    requireValid(claim.interval !== undefined);
    heartbeat(config, ticket, claim.interval, lifetime.signal);
    try {
      report("Standby starting a replacement weekly scan.");
      const result = await checkSecurity(root, "weekly", options, { id, ticket, config });
      report(securityLine(result.summary));
    } catch {
      report("Replacement failed. Check protected inputs and the coordinator for pending work.");
    } finally {
      lifetime.abort();
    }
  }
}

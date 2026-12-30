import type { DatabaseSync } from "node:sqlite";
import type { Ticket } from "./security-coordinator.js";

export interface TakeoverPolicy {
  heartbeatSeconds?: number;
  silenceSeconds?: number;
  maxReplacements?: number;
}

export function takeoverPolicy(value?: TakeoverPolicy) {
  if (value === undefined) return;
  const { heartbeatSeconds = 30, silenceSeconds = 300, maxReplacements = 2 } = value;
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).some(key => !["heartbeatSeconds", "silenceSeconds", "maxReplacements"].includes(key))
    || !Number.isInteger(heartbeatSeconds) || heartbeatSeconds < 1
    || !Number.isInteger(silenceSeconds) || silenceSeconds < heartbeatSeconds * 3 || silenceSeconds > 86400
    || !Number.isInteger(maxReplacements) || maxReplacements < 1 || maxReplacements > 10) {
    throw new Error("Invalid takeover policy");
  }
  return { heartbeatSeconds, silenceSeconds, maxReplacements };
}

// All reads and writes run in the coordinator's BEGIN IMMEDIATE transaction.
// Only its own clock matters. A lease belongs to one generation, never a host.
export function takeoverState(db: DatabaseSync, policy: ReturnType<typeof takeoverPolicy>) {
  db.exec(`CREATE TABLE IF NOT EXISTS heartbeat(generation INTEGER PRIMARY KEY, seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS replacements(id TEXT PRIMARY KEY, count INTEGER NOT NULL);`);

  function renew(generation: number) {
    // A check-in cannot opt an unmonitored manual reservation into takeover.
    const changed = db.prepare("UPDATE heartbeat SET seen=? WHERE generation=?").run(Date.now(), generation);
    if (changed.changes !== 1) throw new Error("Unmonitored reservation");
  }

  function inspect(ticket?: Ticket) {
    if (!policy) throw new Error("Automatic takeover disabled");
    const interval = policy.heartbeatSeconds;
    const row = ticket && db.prepare("SELECT seen FROM heartbeat WHERE generation=?").get(ticket.generation);
    if (!ticket || !row || Date.now() - Number(row.seen) < policy.silenceSeconds * 1000) return { interval };
    const exhausted = !!db.prepare(`SELECT 1 FROM replacements JOIN attempts USING(id)
      WHERE binding=? AND resolved IS NULL AND count>=? LIMIT 1`).get(ticket.binding, policy.maxReplacements);
    return { interval, binding: ticket.binding, generation: ticket.generation, exhausted };
  }

  function start(ticket: Ticket, monitored: boolean, replacement: boolean) {
    db.exec("DELETE FROM heartbeat");
    if (!policy || !monitored) return;
    if (replacement) {
      // Count against every still-open request, including the replacement itself.
      // Starting another manual scan cannot reset a request's retry budget.
      db.prepare(`INSERT INTO replacements SELECT id, 1 FROM attempts WHERE binding=? AND resolved IS NULL
        ON CONFLICT(id) DO UPDATE SET count=count+1`).run(ticket.binding);
    }
    db.prepare("INSERT INTO heartbeat VALUES(?,?)").run(ticket.generation, Date.now());
    return policy.heartbeatSeconds;
  }
  return { start, inspect, renew };
}

/**
 * The public ledger record of one security review (ARC-068, architecture D9 of
 * features/security-review-enforcement). A record holds enumerated values and counts only:
 * no free text, so nothing a reviewed pull request wrote can reach the repository through it.
 */

const sha1 = /^[0-9a-f]{40}$/;
const sha256 = /^[0-9a-f]{64}$/;
const reference = /^[A-Za-z0-9_.:-]{8,128}$/;
const instant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

const scopes = ["focused", "full"] as const;
const verdicts = ["pass", "fail", "incomplete", "overridden"] as const;
const reasons = ["false-positive", "accepted-risk"] as const;
const ciStates = ["unchanged", "unapproved", "approved"] as const;
const tools = ["claude", "codex", "copilot", "other"] as const;
const places = ["ci", "cloud", "local"] as const;
const access = ["write", "outside"] as const;
const sources = ["configured", "security", "docs", "generic"] as const;
const severities = ["critical", "high", "medium", "low"] as const;

export interface LedgerRecord {
  pr: number;
  base: string;
  head: string;
  binding: string;
  scope: typeof scopes[number];
  verdict: typeof verdicts[number];
  override_reason: typeof reasons[number] | null;
  /** Whether the change touched the declared CI definition, and if so whether the maintainer approved it (ARC-071). */
  ci_definition: typeof ciStates[number];
  counts: Record<typeof severities[number], number>;
  reviewed_at: string;
  reviewer_tool: typeof tools[number];
  reviewer_place: typeof places[number];
  reviewer_ref: string;
  author_access: typeof access[number];
  model_source: typeof sources[number];
  renewed_from: string | null;
  carried_from: string | null;
}

export type Validation = { ok: true; record: LedgerRecord } | { ok: false; reason: string };

const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const digestOrNull = (value: unknown) => value === null || (typeof value === "string" && sha256.test(value));
const oneOf = (list: readonly string[]) => (value: unknown) => typeof value === "string" && list.includes(value);

function moment(value: unknown) {
  if (typeof value !== "string" || !instant.test(value)) return false;
  const time = Date.parse(value);
  // Rejects dates the pattern allows but the calendar does not, such as month 13.
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19);
}

function tally(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length === severities.length
    && severities.every((name, index) => keys[index] === name && count((value as Record<string, unknown>)[name]));
}

// The fixed key order, and the check each value must pass.
const fields: [keyof LedgerRecord, (value: unknown) => boolean][] = [
  ["pr", value => Number.isSafeInteger(value) && (value as number) > 0],
  ["base", value => typeof value === "string" && sha1.test(value)],
  ["head", value => typeof value === "string" && sha1.test(value)],
  ["binding", value => typeof value === "string" && sha256.test(value)],
  ["scope", oneOf(scopes)],
  ["verdict", oneOf(verdicts)],
  ["override_reason", value => value === null || oneOf(reasons)(value)],
  ["ci_definition", oneOf(ciStates)],
  ["counts", tally],
  ["reviewed_at", moment],
  ["reviewer_tool", oneOf(tools)],
  ["reviewer_place", oneOf(places)],
  ["reviewer_ref", value => typeof value === "string" && reference.test(value)],
  ["author_access", oneOf(access)],
  ["model_source", oneOf(sources)],
  ["renewed_from", digestOrNull],
  ["carried_from", digestOrNull],
];

/** The one accepted byte form of a record: its keys in the fixed order, two-space indent, one final newline. */
export function serialize(record: LedgerRecord): string {
  const ordered: Record<string, unknown> = {};
  for (const [key] of fields) {
    ordered[key] = key === "counts"
      ? Object.fromEntries(severities.map(name => [name, record.counts[name]]))
      : record[key];
  }
  return JSON.stringify(ordered, null, 2) + "\n";
}

/** Accepts only a complete, well-formed record in its canonical bytes. The reason is one line and quotes no input. */
export function validateRecord(bytes: Uint8Array | string): Validation {
  const fail = (reason: string): Validation => ({ ok: false, reason });
  let text: string;
  try {
    text = typeof bytes === "string" ? bytes : new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return fail("not valid UTF-8");
  }
  if (text.startsWith("\uFEFF")) return fail("starts with a byte-order mark");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return fail("not valid JSON");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail("not a JSON object");
  const record = value as Record<string, unknown>;
  for (const [key, valid] of fields) {
    if (!Object.hasOwn(record, key)) return fail("missing key: " + key);
    if (!valid(record[key])) return fail("invalid value: " + key);
  }
  const known = new Set<string>(fields.map(([key]) => key));
  if (Object.keys(record).some(key => !known.has(key))) return fail("unknown key");
  if ((record.verdict === "overridden") !== (record.override_reason !== null)) {
    return fail("override_reason must be set exactly when the verdict is overridden");
  }
  const checked = record as unknown as LedgerRecord;
  if (serialize(checked) !== text) return fail("not in canonical form");
  return { ok: true, record: checked };
}

export const ledgerDir = "docs/security/reviews/";
export const ledgerIndexPath = ledgerDir + "README.md";

/** Where a valid record lives in the repository. */
export function recordPath(record: LedgerRecord): string {
  return ledgerDir + record.reviewed_at.slice(0, 4) + "/pr-" + record.pr + "-"
    + record.binding.slice(0, 8) + ".json";
}

/** The generated index of the ledger. Its text depends only on the records, so a reader can regenerate and compare it. */
export function ledgerIndex(records: LedgerRecord[]): string {
  const rows = records
    .map(record => ({ record, path: recordPath(record).slice(ledgerDir.length) }))
    .sort((a, b) => (a.record.reviewed_at + a.path < b.record.reviewed_at + b.path ? -1 : 1))
    .map(({ record, path }) => "| " + [
      record.pr, record.reviewed_at, record.scope, record.verdict,
      ...severities.map(name => record.counts[name]),
      "[" + path.slice(path.indexOf("/") + 1) + "](" + path + ")",
    ].join(" | ") + " |");
  return [
    "# Security reviews",
    "",
    "One row per recorded security review of a pull request. This file is generated from the records",
    "beside it. Do not edit it by hand: a version that differs from the generated text takes a full review.",
    "",
    "| Pull request | Reviewed | Scope | Verdict | Critical | High | Medium | Low | Record |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows,
    "",
  ].join("\n");
}

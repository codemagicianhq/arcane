import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { constants } from "node:fs";
import { mkdir, readFile, readdir, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash, generateKeyPairSync } from "node:crypto";
import { signRecoveryAttestation } from "../src/modules/security-recovery-auth.js";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { assessAuthenticatedRecovery, assessRecoveryReconciliation, readRecoveryReceipt, recordRecoveryIntent, recordRecoveryReceipt, stageRecoveryReconciliation } from "../src/modules/security-recovery.js";

let store: string;
let fixture: string;
let location: { root: string; store: string };
const id = "01234567-89ab-4cde-8f01-23456789abcd";
const other = "01234567-89ab-4cde-8f01-23456789abce";
const snapshotManifest = [{ file: "package.json", digest: "1".repeat(64) }, { file: "package-lock.json", digest: "2".repeat(64) }];
const scope = { repository: "a".repeat(64), branch: "b".repeat(64), revision: "c".repeat(64), snapshot: createHash("sha256").update(JSON.stringify(snapshotManifest)).digest("hex"),
  scanner: "e".repeat(64), feed: "f".repeat(64), private: null, mcp: null, review: null };
const binding = createHash("sha256").update(JSON.stringify(scope)).digest("hex");
const advisory = { id: "SYNTHETIC", hits: [{ scope: "production" }] };
const now = new Date().toISOString();
const report = (outcome: "checked" | "findings" = "checked") => ({ version: 1, binding, scope, snapshot_manifest: snapshotManifest, review_bytes: null, report: {
  mode: "weekly", status: outcome, failed: 0, unlocked: 0, toolGaps: 0, audited: 1,
  revision: "9".repeat(64), git_revision: scope.revision, feed_digest: scope.feed,
  checked_at: now, feed_at: now,
  roots: [{ root: ".", status: "audited", packages: 1 }], tools: [],
  inputs: [{ file: "package.json", digest: "1".repeat(64) }, { file: "package-lock.json", digest: "2".repeat(64) }],
  advisories: outcome === "findings" ? [advisory] : [], text: { failed: 0, skipped: 0, checked: 2, reviewed: [], assets: [], findings: [] },
} });
const evidence = (outcome: "checked" | "findings" = "checked") => Buffer.from(JSON.stringify(report(outcome)));
const baseline = Buffer.from("[]");
const findingBaseline = Buffer.from(JSON.stringify(["dependency:" + createHash("sha256").update(JSON.stringify(advisory)).digest("hex")]));
describe.skipIf(process.platform === "win32" || typeof constants.O_NOFOLLOW !== "number")("protected recovery record prototype", () => {
beforeEach(async () => {
  fixture = await createFixtureDir("recovery-records");
  store = join(fixture, "protected");
  const root = join(fixture, "checkout");
  await mkdir(store);
  await mkdir(root);
  location = { root, store };
});
afterEach(async () => { await removeFixtureDir(fixture); });

it("records matching immutable evidence and keeps findings in the receipt", async () => {
  await recordRecoveryIntent(location, { version: 1, id, binding });
  const ref = await recordRecoveryReceipt(location, { binding, ids: [id], outcome: "findings", report: evidence("findings"), baseline: findingBaseline });
  expect(await readRecoveryReceipt(location, ref)).toMatchObject({ binding, ids: [id], outcome: "findings", counts: { advisories: 1, code: 0, secrets: 0 } });
  expect(await recordRecoveryReceipt(location, { binding, ids: [id], outcome: "findings", report: evidence("findings"), baseline: findingBaseline })).toBe(ref);
  expect((await readdir(store)).filter(name => name.startsWith("intent-"))).toHaveLength(1);
});

it("never turns unknown or differently bound requests into receipts", async () => {
  await recordRecoveryIntent(location, { version: 1, id, binding: null });
  await recordRecoveryIntent(location, { version: 1, id: other, binding: "b".repeat(64) });
  for (const request of [[id], [other], [id, other]]) {
    await expect(recordRecoveryReceipt(location, { binding, ids: request, outcome: "checked", report: evidence(), baseline })).rejects.toThrow();
  }
  expect((await readdir(store)).some(name => name.startsWith("receipt-"))).toBe(false);
});

it("refuses incomplete or contradictory evidence before publishing a receipt", async () => {
  await recordRecoveryIntent(location, { version: 1, id, binding });
  const invalid = [
    { ...report(), report: { ...report().report, failed: 1 } },
    { ...report(), report: { ...report().report, advisories: [advisory] } },
    { ...report(), report: { ...report().report, inputs: [] } },
    { ...report(), report: { ...report().report, weekly_pending: true } },
    { ...report(), report: { ...report().report, weekly_pending: "false" } },
    { ...report(), report: { ...report().report, feed_at: "2026-12-25T11:00:00.000Z" } },
    { ...report(), report: { ...report().report, checked_at: new Date(Date.now() - 23 * 3_600_000).toISOString(), feed_at: new Date(Date.now() - 46 * 3_600_000).toISOString() } },
    { ...report(), report: { ...report().report, mcp_digest: "a".repeat(64) } },
    { ...report(), report: { ...report().report, text: { ...report().report.text, assets: [{ reviewed: false }], checked: 1 } } },
    { ...report(), report: { ...report().report, git_revision: "9".repeat(64) } },
    { ...report(), scope: { ...scope, snapshot: "9".repeat(64) } },
    { ...report(), private: "value" },
  ];
  for (const item of invalid) {
    await expect(recordRecoveryReceipt(location, { binding, ids: [id], outcome: "checked", report: Buffer.from(JSON.stringify(item)), baseline })).rejects.toThrow();
  }
  expect((await readdir(store)).some(name => name.startsWith("receipt-"))).toBe(false);
});

it("rejects changed or missing immutable evidence without clearing the intent", async () => {
  await recordRecoveryIntent(location, { version: 1, id, binding });
  const ref = await recordRecoveryReceipt(location, { binding, ids: [id], outcome: "checked", report: evidence(), baseline });
  const receipt = JSON.parse(await readFile(join(store, `receipt-${ref}.json`), "utf8"));
  await writeFile(join(store, `report-${receipt.report}.json`), "{}");
  await expect(readRecoveryReceipt(location, ref)).rejects.toThrow();
  expect(await readFile(join(store, `intent-${id}.json`), "utf8")).toContain(id);
});

it("does not accept replacement of an immutable intent", async () => {
  await recordRecoveryIntent(location, { version: 1, id, binding });
  await expect(recordRecoveryIntent(location, { version: 1, id, binding: "b".repeat(64) })).rejects.toThrow();
});

it("refuses a findings receipt when its baseline would erase the findings", async () => {
  await recordRecoveryIntent(location, { version: 1, id, binding });
  await expect(recordRecoveryReceipt(location, { binding, ids: [id], outcome: "findings", report: evidence("findings"), baseline })).rejects.toThrow();
  const extra = Buffer.from(JSON.stringify(JSON.parse(findingBaseline.toString()).concat("dependency:" + "f".repeat(64))));
  await expect(recordRecoveryReceipt(location, { binding, ids: [id], outcome: "findings", report: evidence("findings"), baseline: extra })).rejects.toThrow();
  expect((await readdir(store)).some(name => name.startsWith("receipt-"))).toBe(false);
});

it("rejects a self-consistent snapshot whose nested package was not audited", async () => {
  const manifest = [...snapshotManifest,
    { file: "nested/package.json", digest: "3".repeat(64) },
    { file: "nested/package-lock.json", digest: "4".repeat(64) }];
  const changedScope = { ...scope, snapshot: createHash("sha256").update(JSON.stringify(manifest)).digest("hex") };
  const changedBinding = createHash("sha256").update(JSON.stringify(changedScope)).digest("hex");
  const envelope = { ...report(), binding: changedBinding, scope: changedScope, snapshot_manifest: manifest,
    report: { ...report().report, text: { ...report().report.text, checked: 4 } } };
  await recordRecoveryIntent(location, { version: 1, id, binding: changedBinding });
  await expect(recordRecoveryReceipt(location, { binding: changedBinding, ids: [id], outcome: "checked",
    report: Buffer.from(JSON.stringify(envelope)), baseline })).rejects.toThrow();
});

it("accepts exact approved review bytes without requiring canonical JSON formatting", async () => {
  const match = { kind: "code", id: "synthetic-rule", file: "package.json", line: 1 };
  const fingerprint = createHash("sha256").update(JSON.stringify([match, snapshotManifest[0].digest])).digest("hex");
  const reviewBytes = Buffer.from(JSON.stringify([fingerprint], null, 2) + "\n");
  const changedScope = { ...scope, review: createHash("sha256").update(reviewBytes).digest("hex") };
  const changedBinding = createHash("sha256").update(JSON.stringify(changedScope)).digest("hex");
  const envelope = { ...report(), binding: changedBinding, scope: changedScope, review_bytes: reviewBytes.toString("base64"),
    report: { ...report().report, review_digest: changedScope.review,
      text: { ...report().report.text, reviewed: [{ ...match, fingerprint }] } } };
  await recordRecoveryIntent(location, { version: 1, id, binding: changedBinding });
  const ref = await recordRecoveryReceipt(location, { binding: changedBinding, ids: [id], outcome: "checked",
    report: Buffer.from(JSON.stringify(envelope)), baseline });
  expect((await readRecoveryReceipt(location, ref)).outcome).toBe("checked");
  envelope.report.text.reviewed[0].file = "package-lock.json";
  await expect(recordRecoveryReceipt(location, { binding: changedBinding, ids: [id], outcome: "checked",
    report: Buffer.from(JSON.stringify(envelope)), baseline })).rejects.toThrow();
});

it("refuses an in-checkout store and linked intent files", async () => {
  const nested = join(location.root, "private");
  await mkdir(nested);
  await expect(recordRecoveryIntent({ ...location, store: nested }, { version: 1, id, binding })).rejects.toThrow();
  const target = join(fixture, "target.json");
  await writeFile(target, JSON.stringify({ version: 1, id, binding }));
  await symlink(target, join(store, `intent-${id}.json`));
  await expect(recordRecoveryReceipt(location, { binding, ids: [id], outcome: "checked", report: evidence(), baseline })).rejects.toThrow();
});

it("rejects missing or changed receipt and baseline without deleting the request", async () => {
  await recordRecoveryIntent(location, { version: 1, id, binding });
  const ref = await recordRecoveryReceipt(location, { binding, ids: [id], outcome: "checked", report: evidence(), baseline });
  const path = join(store, `receipt-${ref}.json`);
  const receipt = JSON.parse(await readFile(path, "utf8"));
  await writeFile(join(store, `baseline-${receipt.baseline}.json`), "[1]");
  await expect(readRecoveryReceipt(location, ref)).rejects.toThrow();
  await unlink(path);
  await expect(readRecoveryReceipt(location, ref)).rejects.toThrow();
  expect(await readFile(join(store, `intent-${id}.json`), "utf8")).toContain(id);
});

it("requires the trusted producer and current generation before cross-home assessment", async () => {
  const local = { root: location.root, store: join(fixture, "other-home") };
  await mkdir(local.store);
  await recordRecoveryIntent(location, { version: 1, id, binding });
  await recordRecoveryIntent(local, { version: 1, id, binding });
  const receipt = await recordRecoveryReceipt(location, { binding, ids: [id], outcome: "findings", report: evidence("findings"), baseline: findingBaseline });
  const keys = generateKeyPairSync("ed25519");
  const other = generateKeyPairSync("ed25519");
  const attestation = signRecoveryAttestation({ receipt, binding, generation: 1, ...keys });
  const input = { local, shared: location, id, binding, receipt, generation: 1, publicKey: keys.publicKey, attestation };
  expect(await assessAuthenticatedRecovery(input)).toMatchObject({ pending: true, outcome: "findings", counts: { advisories: 1 } });
  await expect(assessAuthenticatedRecovery({ ...input, generation: 2 })).rejects.toThrow("Untrusted");
  await expect(assessAuthenticatedRecovery({ ...input, publicKey: other.publicKey })).rejects.toThrow("Untrusted");
  await writeFile(join(store, `receipt-${receipt}.json`), "{}");
  await expect(assessAuthenticatedRecovery(input)).rejects.toThrow();
  expect(await readFile(join(local.store, `intent-${id}.json`), "utf8")).toContain(id);
});

it("assesses a matching receipt in another home without clearing its local intent", async () => {
  const localStore = join(fixture, "second-home");
  await mkdir(localStore);
  const local = { root: location.root, store: localStore };
  await recordRecoveryIntent(location, { version: 1, id, binding });
  await recordRecoveryIntent(local, { version: 1, id, binding });
  const ref = await recordRecoveryReceipt(location, { binding, ids: [id], outcome: "findings", report: evidence("findings"), baseline: findingBaseline });
  const result = await assessRecoveryReconciliation({ local, shared: location, id, binding, receipt: ref });
  expect(result).toMatchObject({ pending: true, outcome: "findings", counts: { advisories: 1 } });
  expect(await stageRecoveryReconciliation({ local, shared: location, id, binding, receipt: ref })).toEqual(result);
  expect(await stageRecoveryReconciliation({ local, shared: location, id, binding, receipt: ref })).toEqual(result);
  const resolution = JSON.parse(await readFile(join(localStore, `resolution-${id}-${ref}.json`), "utf8"));
  expect(resolution).toMatchObject({ id, binding, outcome: "findings", counts: { advisories: 1 } });
  await recordRecoveryIntent(location, { version: 1, id: other, binding });
  const second = await recordRecoveryReceipt(location, { binding, ids: [id, other], outcome: "findings", report: evidence("findings"), baseline: findingBaseline });
  expect(second).not.toBe(ref);
  expect(await stageRecoveryReconciliation({ local, shared: location, id, binding, receipt: second })).toEqual(result);
  expect((await readdir(localStore)).filter(name => name.startsWith(`resolution-${id}-`))).toHaveLength(2);
  expect(await readFile(join(localStore, `intent-${id}.json`), "utf8")).toContain(id);
  await expect(assessRecoveryReconciliation({ local, shared: location, id, binding: "f".repeat(64), receipt: ref })).rejects.toThrow();
  await expect(assessRecoveryReconciliation({ local, shared: location, id: other, binding, receipt: ref })).rejects.toThrow();
});
});

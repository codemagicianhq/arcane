import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";

const fault = vi.hoisted(() => ({ mode: "", receiptLinked: false, store: "" }));
vi.mock("node:fs/promises", async importOriginal => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    async open(path: Parameters<typeof actual.open>[0], ...args: Parameters<typeof actual.open> extends [unknown, ...infer R] ? R : never) {
      const handle = await actual.open(path, ...args);
      return new Proxy(handle, { get(target, key) {
        if (key === "sync") return async () => {
          if ((fault.mode === "temp-sync" && String(path).includes(".recovery-"))
            || (fault.mode === "receipt-dir-sync" && fault.receiptLinked && String(path) === fault.store)) throw new Error("synthetic sync failure");
          return target.sync();
        };
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      } });
    },
    async link(existing: Parameters<typeof actual.link>[0], destination: Parameters<typeof actual.link>[1]) {
      if (String(destination).includes("receipt-")) {
        if (fault.mode === "receipt-link") throw new Error("synthetic link failure");
        await actual.link(existing, destination);
        fault.receiptLinked = true;
        return;
      }
      return actual.link(existing, destination);
    },
  };
});
import { recordRecoveryIntent, recordRecoveryReceipt, readRecoveryReceipt, stageRecoveryReconciliation } from "../src/modules/security-recovery.js";

let fixture: string;
let location: { root: string; store: string };
const id = "01234567-89ab-4cde-8f01-23456789abcd";
const manifest = [{ file: "package.json", digest: "1".repeat(64) }, { file: "package-lock.json", digest: "2".repeat(64) }];
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const scope = { repository: "a".repeat(64), branch: "b".repeat(64), revision: "c".repeat(64), snapshot: sha(JSON.stringify(manifest)),
  scanner: "e".repeat(64), feed: "f".repeat(64), private: null, mcp: null, review: null };
const binding = sha(JSON.stringify(scope));
const now = new Date().toISOString();
const evidence = Buffer.from(JSON.stringify({ version: 1, binding, scope, snapshot_manifest: manifest, review_bytes: null, report: {
  mode: "weekly", status: "checked", failed: 0, unlocked: 0, toolGaps: 0, audited: 1, revision: "9".repeat(64),
  git_revision: scope.revision, feed_digest: scope.feed, checked_at: now, feed_at: now,
  roots: [{ root: ".", status: "audited", packages: 1 }], tools: [], inputs: manifest, advisories: [],
  text: { checked: 2, failed: 0, skipped: 0, findings: [], reviewed: [], assets: [] },
} }));
const request = { binding, ids: [id], outcome: "checked" as const, report: evidence, baseline: Buffer.from("[]") };

describe.skipIf(process.platform === "win32" || typeof constants.O_NOFOLLOW !== "number")("protected recovery fault prototype", () => {
beforeEach(async () => {
  fixture = await createFixtureDir("recovery-faults");
  location = { root: join(fixture, "checkout"), store: join(fixture, "protected") };
  await mkdir(location.root); await mkdir(location.store);
  fault.mode = ""; fault.receiptLinked = false; fault.store = location.store;
});
afterEach(async () => { fault.mode = ""; await removeFixtureDir(fixture); });

it("removes a temporary file when its fsync fails", async () => {
  fault.mode = "temp-sync";
  await expect(recordRecoveryIntent(location, { version: 1, id, binding })).rejects.toThrow();
  expect(await readdir(location.store)).toEqual([]);
});

it("leaves no receipt when publication fails and can retry", async () => {
  await recordRecoveryIntent(location, { version: 1, id, binding });
  fault.mode = "receipt-link";
  await expect(recordRecoveryReceipt(location, request)).rejects.toThrow();
  expect((await readdir(location.store)).some(name => name.startsWith("receipt-"))).toBe(false);
  fault.mode = "";
  const ref = await recordRecoveryReceipt(location, request);
  expect((await readRecoveryReceipt(location, ref)).outcome).toBe("checked");
});

it("refuses to trust a visible receipt until directory sync succeeds", async () => {
  await recordRecoveryIntent(location, { version: 1, id, binding });
  fault.mode = "receipt-dir-sync";
  await expect(recordRecoveryReceipt(location, request)).rejects.toThrow();
  const name = (await readdir(location.store)).find(item => /^receipt-[a-f0-9]{64}\.json$/.test(item));
  expect(name).toBeDefined();
  const ref = name!.slice("receipt-".length, -".json".length);
  await expect(readRecoveryReceipt(location, ref)).rejects.toThrow();
  fault.mode = "";
  expect((await readRecoveryReceipt(location, ref)).outcome).toBe("checked");
});

it("retains the second home's intent when staging fails and retries safely", async () => {
  const local = { root: location.root, store: join(fixture, "other-home") };
  await mkdir(local.store);
  await recordRecoveryIntent(location, { version: 1, id, binding });
  await recordRecoveryIntent(local, { version: 1, id, binding });
  const ref = await recordRecoveryReceipt(location, request);
  fault.store = local.store; fault.mode = "receipt-dir-sync"; fault.receiptLinked = true;
  const input = { local, shared: location, id, binding, receipt: ref };
  await expect(stageRecoveryReconciliation(input)).rejects.toThrow();
  expect(await readFile(join(local.store, `intent-${id}.json`), "utf8")).toContain(id);
  fault.mode = "";
  expect(await stageRecoveryReconciliation(input)).toMatchObject({ pending: true, outcome: "checked" });
  expect(await readFile(join(local.store, `intent-${id}.json`), "utf8")).toContain(id);
});
});

import { describe, expect, it } from "vitest";
import { ledgerIndex, ledgerIndexPath, recordPath, serialize, validateRecord, type LedgerRecord } from "../src/modules/security-ledger.js";

const valid: LedgerRecord = {
  pr: 598,
  base: "a".repeat(40),
  head: "b".repeat(40),
  binding: "0123456789abcdef".repeat(4),
  scope: "focused",
  verdict: "pass",
  override_reason: null,
  ci_definition: "unchanged",
  counts: { critical: 0, high: 0, medium: 1, low: 2 },
  reviewed_at: "2026-12-29T05:00:00Z",
  reviewer_tool: "claude",
  reviewer_place: "ci",
  reviewer_ref: "52412036260",
  author_access: "write",
  model_source: "configured",
  renewed_from: null,
  carried_from: null,
};
const bytes = (record: unknown) => JSON.stringify(record, null, 2) + "\n";
const reason = (input: Uint8Array | string) => {
  const result = validateRecord(input);
  return result.ok ? "accepted" : result.reason;
};
const changed = (change: Record<string, unknown>) => reason(bytes({ ...valid, ...change }));

describe("a valid record", () => {
  it("is accepted, as text or bytes, and maps to its path", () => {
    const text = serialize(valid);
    expect(text).toBe(bytes(valid));
    for (const input of [text, new TextEncoder().encode(text)]) {
      const result = validateRecord(input);
      expect(result).toEqual({ ok: true, record: valid });
    }
    expect(recordPath(valid)).toBe("docs/security/reviews/2026/pr-598-01234567.json");
  });

  it("accepts every enumerated value, fractional seconds, and earlier bindings", () => {
    expect(changed({ scope: "full", reviewed_at: "2027-01-02T03:04:05.678Z" })).toBe("accepted");
    for (const verdict of ["fail", "incomplete"]) expect(changed({ verdict })).toBe("accepted");
    for (const override_reason of ["false-positive", "accepted-risk"]) {
      expect(changed({ verdict: "overridden", override_reason })).toBe("accepted");
    }
    for (const reviewer_tool of ["codex", "copilot", "other"]) expect(changed({ reviewer_tool })).toBe("accepted");
    for (const reviewer_place of ["cloud", "local"]) expect(changed({ reviewer_place })).toBe("accepted");
    for (const model_source of ["security", "docs", "generic"]) expect(changed({ model_source })).toBe("accepted");
    expect(changed({ author_access: "outside", renewed_from: "c".repeat(64), carried_from: "d".repeat(64) }))
      .toBe("accepted");
    expect(recordPath({ ...valid, pr: 7, reviewed_at: "2027-01-02T03:04:05.678Z" }))
      .toBe("docs/security/reviews/2027/pr-7-01234567.json");
  });

  it("serializes its keys in the fixed order whatever order it was built in", () => {
    const reversed = Object.fromEntries(Object.entries(valid).reverse()) as unknown as LedgerRecord;
    reversed.counts = { low: 2, medium: 1, high: 0, critical: 0 };
    expect(serialize(reversed)).toBe(bytes(valid));
  });
});

describe("the generated index", () => {
  it("depends only on the records, lists them by review time, and holds no free text", () => {
    const later = { ...valid, pr: 7, binding: "f".repeat(64), reviewed_at: "2027-01-02T03:04:05Z", verdict: "fail" as const };
    const same = { ...valid, pr: 12, binding: "e".repeat(64) };
    const text = ledgerIndex([later, same, valid]);
    expect(text).toBe(ledgerIndex([valid, later, same]));
    expect(text.split("\n").slice(-4)).toEqual([
      "| 12 | 2026-12-29T05:00:00Z | focused | pass | 0 | 0 | 1 | 2 | [pr-12-eeeeeeee.json](2026/pr-12-eeeeeeee.json) |",
      "| 598 | 2026-12-29T05:00:00Z | focused | pass | 0 | 0 | 1 | 2 | [pr-598-01234567.json](2026/pr-598-01234567.json) |",
      "| 7 | 2027-01-02T03:04:05Z | focused | fail | 0 | 0 | 1 | 2 | [pr-7-ffffffff.json](2027/pr-7-ffffffff.json) |",
      "",
    ]);
    expect(ledgerIndex([])).toMatch(/^# Security reviews\n[^]*\| --- \|\n$/);
    expect(ledgerIndexPath).toBe("docs/security/reviews/README.md");
  });
});

describe("a malformed record", () => {
  it("is rejected with a one-line reason that quotes no input", () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ note: "free text" }, "unknown key"],
      [{ counts: { ...valid.counts, high: "1" } }, "invalid value: counts"],
      [{ binding: "g".repeat(64) }, "invalid value: binding"],
      [{ verdict: "approved" }, "invalid value: verdict"],
      [{ reviewer_ref: "run 52412036260" }, "invalid value: reviewer_ref"],
    ];
    for (const [change, expected] of cases) {
      const text = changed(change);
      expect(text).toBe(expected);
      expect(text).not.toMatch(/\n|free text|approved|run 5/);
    }
    const missing = Object.fromEntries(Object.entries(valid).filter(([key]) => key !== "head"));
    expect(reason(bytes(missing))).toBe("missing key: head");
  });

  it("rejects every other wrong value shape", () => {
    const wrong: Record<string, unknown[]> = {
      pr: [0, -1, 1.5, "598", null],
      base: ["A".repeat(40), "a".repeat(39), "a".repeat(64), 1],
      head: ["b".repeat(41), null],
      binding: ["0".repeat(40), 5],
      scope: ["none", 1],
      override_reason: ["because", 0],
      ci_definition: ["changed", null, true],
      counts: [null, [], { critical: 0, high: 0, medium: 0 }, { ...valid.counts, extra: 0 },
        { high: 0, critical: 0, medium: 1, low: 2 }, { ...valid.counts, low: -1 }, { ...valid.counts, low: 1.5 }],
      reviewed_at: ["2026-12-29T05:00:00+00:00", "2026-12-29 05:00:00Z", "2026-13-29T05:00:00Z",
        "2026-02-30T05:00:00Z", "2026-12-29T05:00:00.1Z", 20261229],
      reviewer_tool: ["gemini"],
      reviewer_place: ["laptop"],
      reviewer_ref: ["short", "x".repeat(129), "has/slash-12345"],
      author_access: ["admin"],
      model_source: ["custom"],
      renewed_from: ["e".repeat(40), 0],
      carried_from: ["E".repeat(64), ""],
    };
    for (const [key, values] of Object.entries(wrong)) {
      for (const value of values) expect(changed({ [key]: value }), key).toBe("invalid value: " + key);
    }
  });

  it("requires a reason exactly when the verdict is overridden", () => {
    const expected = "override_reason must be set exactly when the verdict is overridden";
    expect(changed({ verdict: "overridden" })).toBe(expected);
    expect(changed({ override_reason: "false-positive" })).toBe(expected);
  });

  it("rejects bytes that differ from the canonical serialization", () => {
    const text = serialize(valid);
    const reordered = Object.fromEntries([["head", valid.head], ...Object.entries(valid)]);
    const inputs = [
      JSON.stringify(valid),
      text + "\n",
      text.trimEnd(),
      text.replace(/\n/g, "\r\n"),
      bytes(reordered),
      text.replace('"pr": 598', '"pr": 598.0'),
      text.replace('"pr": 598', '"pr": 5.98e2'),
      text.replace("{", '{\n  "pr": 1,'),
    ];
    for (const input of inputs) expect(reason(input)).toBe("not in canonical form");
  });

  it("rejects what is not a single JSON object in UTF-8 without a byte-order mark", () => {
    const text = serialize(valid);
    expect(reason("\uFEFF" + text)).toBe("starts with a byte-order mark");
    expect(reason(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(text)])))
      .toBe("starts with a byte-order mark");
    expect(reason(new Uint8Array([0xff, 0xfe, 0x7b]))).toBe("not valid UTF-8");
    expect(reason(text + "{}")).toBe("not valid JSON");
    expect(reason("")).toBe("not valid JSON");
    for (const input of ["null", "[]", '"text"', "7"]) expect(reason(input + "\n")).toBe("not a JSON object");
  });
});

describe("the CI definition key (ARC-071)", () => {
  it("accepts its three values and sits after the override reason", () => {
    for (const ci_definition of ["unchanged", "unapproved", "approved"]) expect(changed({ ci_definition })).toBe("accepted");
    const keys = Object.keys(JSON.parse(serialize(valid)));
    expect(keys.indexOf("ci_definition")).toBe(keys.indexOf("override_reason") + 1);
    const without = Object.fromEntries(Object.entries(valid).filter(([key]) => key !== "ci_definition"));
    expect(reason(bytes(without))).toBe("missing key: ci_definition");
  });
});

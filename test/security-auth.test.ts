import { beforeEach, expect, it, vi } from "vitest";
import { collectorToken } from "../src/modules/security-auth.js";

const spawn = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ spawnSync: spawn }));
beforeEach(() => { spawn.mockReset(); });

it("keeps manual tokens and missing credentials independent of gh", () => {
  expect(collectorToken(false, "fixture")).toBe("fixture");
  expect(collectorToken(false)).toBe("");
  expect(() => collectorToken(true, "fixture")).toThrow("Unset ARCANE_SECURITY_GITHUB_TOKEN");
  expect(spawn).not.toHaveBeenCalled();
});

it("uses the github.com login without forwarding token or host overrides", () => {
  spawn.mockReturnValue({ status: 0, stdout: "fake_token\n" });
  expect(collectorToken(true)).toBe("fake_token");
  expect(spawn).toHaveBeenCalledWith("gh", ["auth", "token", "--hostname", "github.com"],
    expect.objectContaining({ stdio: ["ignore", "pipe", "ignore"], timeout: 10000 }));
  expect(Object.keys(spawn.mock.calls[0][2].env).sort()).toEqual(
    ["APPDATA", "GH_PROMPT_DISABLED", "HOME", "PATH", "SystemRoot"]);
});

it.each([
  { status: 1, stdout: "fixture" },
  { status: 0, stdout: "fixture\nsecond" },
  { status: 0, stdout: " " },
  { status: null, error: new Error("fixture") },
])("rejects bad CLI output without exposing diagnostics", result => {
  spawn.mockReturnValue(result);
  expect(() => collectorToken(true)).toThrow(/^GitHub CLI authentication unavailable[.] Check gh auth status --hostname github[.]com[.]$/);
});

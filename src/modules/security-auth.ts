import { spawnSync } from "node:child_process";

export class CollectorAuthError extends Error {}

// Only invoked by an explicit collector option. Never forward helper diagnostics.
export function collectorToken(useCli: boolean, token = ""): string {
  if (!useCli) return token;
  if (token) throw new CollectorAuthError("Unset ARCANE_SECURITY_GITHUB_TOKEN when using --github-cli.");
  const { HOME, PATH, SystemRoot, APPDATA } = process.env;
  const result = spawnSync("gh", ["auth", "token", "--hostname", "github.com"], {
    env: { HOME, PATH, SystemRoot, APPDATA, GH_PROMPT_DISABLED: "1" },
    stdio: ["ignore", "pipe", "ignore"], encoding: "utf8", timeout: 10000, maxBuffer: 8192,
  });
  const value = result.stdout?.trim();
  if (result.error || result.status !== 0 || !value || !/^[A-Za-z0-9_]+$/.test(value)) {
    throw new CollectorAuthError("GitHub CLI authentication unavailable. Check gh auth status --hostname github.com.");
  }
  return value;
}

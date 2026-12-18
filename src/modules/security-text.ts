import { lstat, readFile, readdir } from "node:fs/promises";
import { SECRETS_RULES } from "./secrets-scan.js";
import { join, relative } from "node:path";

// A small offline baseline. Never store source lines or secret values.
const rules = [
  ...SECRETS_RULES.map(rule => ({ kind: "secret" as const, id: rule.label, pattern: rule.pattern })),
  { kind: "secret", id: "literal-credential", pattern: /\b(?:api[_-]?key|password|secret|access[_-]?token)["']?\s*[:=]\s*["'][^"'\s]{12,}["']/i },
  { kind: "secret", id: "token", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|AKIA[A-Z0-9]{16})\b/ },
  { kind: "code", id: "dynamic-evaluation", pattern: /\b(?:eval|new\s+Function)\s*\(/ },
  { kind: "code", id: "shell-execution", pattern: /\b(?:shell\s*:\s*true|os\.system\s*\(|subprocess\..*?shell\s*=\s*True)/ },
  { kind: "code", id: "unsafe-html", pattern: /\.innerHTML\s*=|dangerouslySetInnerHTML\s*=/ },
  { kind: "code", id: "tls-verification", pattern: /\brejectUnauthorized\s*:\s*false/ },
] as const;

export function scanLines(file: string, content: string) {
  const findings: { kind: "secret" | "code"; id: string; file: string; line: number }[] = [];
  const code = /\.(?:[cm]?[jt]sx?|py|html?|vue|svelte)$/i.test(file);
  const lines = content.split("\n");
  for (const [index, line] of lines.entries()) {
    let secret = false;
    for (const rule of rules) {
      if (rule.kind === "secret" && secret) continue;
      if ((code || rule.kind === "secret") && rule.pattern.test(line)) {
        if (rule.kind === "secret") secret = true;
        findings.push({ kind: rule.kind, id: rule.id, file, line: index + 1 });
      }
    }
  }
  return findings;
}

export async function scanText(root: string) {
  const findings: { kind: "secret" | "code"; id: string; file: string; line: number }[] = [];
  let checked = 0;
  let skipped = 0;
  let failed = 0;
  async function visit(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const path = join(dir, entry.name);
      try {
        if (entry.isDirectory()) {
          await visit(path);
          continue;
        }
        if (!entry.isFile() || (await lstat(path)).size > 5_000_000) {
          skipped++;
          continue;
        }
        const bytes = await readFile(path);
        if (bytes.includes(0)) { skipped++; continue; }
        const file = relative(root, path);
        checked++;
        findings.push(...scanLines(file, bytes.toString("utf8")));
      } catch {
        failed++;
      }
    }
  }
  await visit(root).catch(() => failed++);
  return { findings, checked, skipped, failed };
}

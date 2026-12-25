import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { resolveRealPath } from "./real-path.js";
import { SECRETS_RULES } from "./secrets-scan.js";
import { isAbsolute, join, relative, sep } from "node:path";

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
  const azurePipeline = /(?:^|[\\/])azure-pipelines(?:-[a-z0-9_-]+)?\.ya?ml$/i.test(file);
  const lines = content.split("\n");
  for (const [index, line] of lines.entries()) {
    // Only a complete Azure variable mapping is a reference. Keep scanning
    // the same line for provider-specific credentials and every other rule.
    const tokenMacro = azurePipeline && /^[ \t]*[A-Z0-9_]*TOKEN[A-Z0-9_]*:[ \t]*\$\(/.test(line);
    const variableMapping = tokenMacro && /^[ \t]*[A-Z_][A-Z0-9_]*:[ \t]*\$\([A-Za-z_][A-Za-z0-9_.]*\)[ \t]*\r?$/.test(line);
    let secret = false;
    for (const rule of rules) {
      if (rule.kind === "secret" && secret) continue;
      if (variableMapping && rule.id === "generic-token") continue;
      if ((code || rule.kind === "secret") && (rule.pattern.test(line) || (tokenMacro && rule.id === "generic-token"))) {
        if (rule.kind === "secret") secret = true;
        findings.push({ kind: rule.kind, id: rule.id, file, line: index + 1 });
      }
    }
  }
  return findings;
}

const sha = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

async function reviewedKeys(root: string, path?: string, digest?: string): Promise<Set<string>> {
  if (!path && !digest) return new Set();
  if (!path || !digest || !isAbsolute(path) || resolveRealPath(path).startsWith(root + sep)
    || !(await lstat(path)).isFile()) throw new Error("Invalid weekly review location");
  const bytes = await readFile(path);
  if (sha(bytes) !== digest) throw new Error("Weekly review changed");
  const keys = JSON.parse(bytes.toString("utf8"));
  if (!Array.isArray(keys) || keys.some(key => typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key))) {
    throw new Error("Invalid weekly review");
  }
  return new Set(keys);
}

type Finding = ReturnType<typeof scanLines>[number] & { fingerprint: string };

// Only simple, single-frame WebP. Keep extended containers and extra chunks excluded.
function simpleWebP(bytes: Buffer): boolean {
  if (bytes.length < 26 || bytes.toString("latin1", 0, 4) !== "RIFF"
    || bytes.readUInt32LE(4) !== bytes.length - 8
    || bytes.toString("latin1", 8, 12) !== "WEBP") return false;
  const size = bytes.readUInt32LE(16);
  const padding = size % 2;
  if (20 + size + padding !== bytes.length || (padding && bytes.at(-1) !== 0)) return false;

  const codec = bytes.toString("latin1", 12, 16);
  if (codec === "VP8L") return size > 5 && bytes[20] === 0x2f && (bytes[24] & 0xe0) === 0;
  return codec === "VP8 " && size > 10 && (bytes[20] & 1) === 0
    && bytes.readUIntBE(23, 3) === 0x9d012a
    && (bytes.readUInt16LE(26) & 0x3fff) !== 0 && (bytes.readUInt16LE(28) & 0x3fff) !== 0;
}

// Identify candidates for manual review only. A signature never grants an exception.
function imageKind(file: string, bytes: Buffer): string | undefined {
  const header = bytes.subarray(0, 8).toString("hex");
  if (/\.webp$/i.test(file) && simpleWebP(bytes)) return "webp";
  if (/\.png$/i.test(file) && header === "89504e470d0a1a0a") return "png";
  if (/\.jpe?g$/i.test(file) && header.startsWith("ffd8ff")
    && bytes.subarray(-2).toString("hex") === "ffd9") return "jpeg";
  if (/\.gif$/i.test(file) && /^47494638(37|39)61/.test(header)
    && bytes.at(-1) === 0x3b) return "gif";
  if (/\.ico$/i.test(file) && header.startsWith("00000100") && bytes.length >= 22) {
    const count = bytes.readUInt16LE(4);
    if (count && 6 + 16 * count <= bytes.length) return "ico";
  }
}

export async function scanText(root: string, path?: string, digest?: string) {
  const keys = await reviewedKeys(root, path, digest);
  const findings: Finding[] = [];
  const reviewed: Finding[] = [];
  const assets: { file: string; fingerprint: string; reviewed: boolean }[] = [];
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
        const file = relative(root, path);
        if (bytes.includes(0)) {
          const kind = imageKind(file, bytes);
          if (kind) {
            const fingerprint = sha(JSON.stringify([kind, file, sha(bytes)]));
            const accepted = keys.has(fingerprint);
            assets.push({ file, fingerprint, reviewed: accepted });
            if (accepted) continue;
          }
          skipped++;
          continue;
        }
        checked++;
        const matches = scanLines(file, bytes.toString("utf8"));
        if (!matches.length) continue;
        const hash = sha(bytes);
        for (const match of matches) {
          const fingerprint = sha(JSON.stringify([match, hash]));
          (keys.has(fingerprint) ? reviewed : findings).push({ ...match, fingerprint });
        }
      } catch {
        failed++;
      }
    }
  }
  await visit(root).catch(() => failed++);
  return { findings, reviewed, assets, checked, skipped, failed };
}

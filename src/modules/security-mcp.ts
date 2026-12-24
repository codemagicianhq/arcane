import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { isAbsolute, sep } from "node:path";
import semver from "semver";
import { resolveRealPath } from "./real-path.js";

export interface McpOptions {
  mcpPolicy?: string;
  mcpDigest?: string;
}

export interface ToolEvidence {
  file: string;
  status: "unresolved" | "estimated" | "failed" | "locked" | "audited";
  pinned?: boolean;
  root?: string;
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Only literal, repository-relative ESM entry points in a separate directory.
// No runtime arguments before the launcher, substitutions or alternate cwd.
export function launcherPath(server: unknown): string | undefined {
  if (!object(server) || server.command !== "node" || !Array.isArray(server.args)
    || !server.args.every(x => typeof x === "string") || Object.hasOwn(server, "cwd")
    || (server.env !== undefined && (!object(server.env)
      || Object.keys(server.env).some(k => /^(node_options|node_path|path)$/i.test(k))))) return;
  const path = server.args[0];
  if (typeof path === "string" && /^(?:[a-zA-Z0-9_][\w.-]*\/)+[\w][\w.-]*\.mjs$/.test(path)
    && !path.toLowerCase().split("/").includes("node_modules")) return path;
}

export function launcherPaths(text: string): string[] {
  try {
    const config = JSON.parse(text);
    const servers = config.mcpServers ?? config.servers;
    return object(servers) ? Object.values(servers).flatMap(s => launcherPath(s) ?? []) : [];
  } catch {
    return []; // inspect reports malformed tool files independently
  }
}

// The checkout must never be able to approve its own launcher code. Validate
// against the original checkout even when PR inspection uses a temporary tree.
export async function readMcpPolicy(root: string, options: McpOptions): Promise<unknown[]> {
  const { mcpPolicy: path, mcpDigest } = options;
  if (!path && !mcpDigest) return [];
  if (!path || !isAbsolute(path) || !mcpDigest || resolveRealPath(path) !== path
      || path.startsWith(root + sep) || !(await lstat(path)).isFile()) throw new Error("Invalid MCP policy path");
  const bytes = await readFile(path);
  if (createHash("sha256").update(bytes).digest("hex") !== mcpDigest) throw new Error("MCP policy changed");
  const rules = JSON.parse(bytes.toString("utf8"));
  if (!Array.isArray(rules)) throw new Error("Invalid MCP policy");
  return rules;
}

export interface LauncherBinding {
  config: string;
  server: string;
  launcher: string;
  launcherSha256: string;
  configSha256: string;
  manifestSha256: string;
  lockSha256: string;
}

export function matchesLockedTool(rules: unknown[], binding: LauncherBinding, pkg: unknown, lock: unknown): boolean {
  const matches = rules.filter(rule => object(rule) && rule.config === binding.config
    && rule.server === binding.server);
  const rule = matches[0];
  if (matches.length !== 1 || !object(rule) ||
      !Object.entries(binding).every(([key, value]) => rule[key] === value)) return false;
  const { package: name, bin, entry } = rule;
  if (typeof name !== "string" || !/^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/.test(name)
    || typeof bin !== "string" || !/^[\w][\w.-]*$/.test(bin)
    || typeof entry !== "string" || !/^(?:[\w][\w.-]*\/)*[\w][\w.-]*\.[cm]?js$/.test(entry)
    || !object(pkg) || !object(pkg.dependencies) || !object(lock) || lock.lockfileVersion !== 3
    || !object(lock.packages)) return false;
  const pin = pkg.dependencies[name];
  const root = lock.packages[""];
  const tool = lock.packages["node_modules/" + name];
  if (typeof pin !== "string" || semver.valid(pin) !== pin || !object(root)
    || !object(root.dependencies) || root.dependencies[name] !== pin
    || !object(tool) || tool.version !== pin || !object(tool.bin) || tool.bin[bin] !== entry) return false;

  // A matching name and version alone cannot authenticate a different tarball.
  return Object.entries(lock.packages).every(([path, item]) => {
    if (!path) return true;
    if (!object(item) || typeof item.version !== "string" || item.link || typeof item.integrity !== "string"
      || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(item.integrity)) return false;
    const id = path.split("node_modules/").pop()!;
    return (!Object.hasOwn(item, "name") || item.name === id)
      && item.resolved === "https://registry.npmjs.org/" + id + "/-/" + id.split("/").pop() + "-" + item.version + ".tgz";
  });
}

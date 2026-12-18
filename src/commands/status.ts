import { readSecurity, securityLine } from "../modules/security.js";
import { dirname } from "node:path";
import {
  readManifest,
  ManifestNotFoundError,
} from "../modules/manifest.js";
import { collectVersions } from "../modules/state/versions.js";
import { generateVersionDriftDiagram } from "../modules/diagram-generator.js";
import {
  CLAUDE_PRECEDENCE_NOTE,
  FANOUT_CLIENT_LABELS,
  effectiveSpellScope,
  VSCODE_USER_TIER_NOTE,
  inspectUserTierFanout,
  misplacedUserManifestMessage,
  resolveInstallScope,
  userTierRoot,
} from "../modules/user-tier.js";
import type { InstallScope } from "../types.js";

/**
 * Runs the `spell status` command.
 *
 * Reads .arcane.json, checks for an available update, then prints
 * a formatted table of installed components + a version footer.
 *
 * @param targetDir  Directory containing the Arcane installation (the
 *   `~/.arcane` store when `options.user` is set)
 * @param packageVersion  Current package version string
 * @param options.user  Report on the per-user tier instead of a repository (CS-04)
 */
export async function runStatus(
  targetDir: string,
  packageVersion: string,
  options: { user?: boolean } = {},
): Promise<void> {
  // Read existing manifest
  let manifest;
  try {
    manifest = await readManifest(targetDir);
  } catch (err) {
    if (err instanceof ManifestNotFoundError) {
      console.error(
        `Not initialized. Run "spell init${options.user ? " --user" : ""}" first.`,
      );
      process.exit(1);
      return; // guard: process.exit is mocked in tests
    }
    throw err;
  }

  const resolvedScope = resolveInstallScope(targetDir, manifest.scope, options.user);
  if (resolvedScope.misplacedUserManifest) {
    console.error(misplacedUserManifestMessage(targetDir));
    process.exit(1);
    return;
  }
  const scope: InstallScope = resolvedScope.scope;

  if (scope !== "user") {
    const security = await readSecurity(targetDir);
    if (security.status !== "checked") console.log(securityLine(security));
  }

  if (manifest.components.length === 0) {
    console.log("No components installed.");
    return;
  }

  // Check for update (never throws). The versions section is computed once,
  // in state/versions.ts, for this command and `spell state --json` alike
  // (ARC-044 consequence 1); status keeps its default-on lookup.
  const { versions, lookup } = await collectVersions(manifest, packageVersion, { online: true });
  const versionResult = lookup ?? { current: packageVersion, latest: null, updateAvailable: false };

  // ─── Print component table ─────────────────────────────────────────────────

  // Compute column widths
  const nameWidth = Math.max(
    "Component".length,
    ...manifest.components.map((c) => c.name.length),
  );
  const filesWidth = "Files".length;
  const versionWidth = Math.max(
    "Version".length,
    ...manifest.components.map((c) => c.installedVersion.length),
  );

  const pad = (s: string, n: number) => s.padEnd(n);
  const rpad = (s: string, n: number) => s.padStart(n);

  console.log(
    `  ${pad("Component", nameWidth)}  ${rpad("Files", filesWidth)}  ${pad("Version", versionWidth)}`,
  );
  console.log(
    `  ${"-".repeat(nameWidth)}  ${"-".repeat(filesWidth)}  ${"-".repeat(versionWidth)}`,
  );

  for (const component of manifest.components) {
    const label = component.name;
    const fileCount = component.files.length.toString();
    const displayVersion = component.installedVersion;
    console.log(
      `  ${pad(label, nameWidth)}  ${rpad(fileCount, filesWidth)}  ${displayVersion}`,
    );
  }

  // ─── Scope (ARC-045 decision 3 / CS-04) ────────────────────────────────────
  // Which tier this manifest is, and -- for the user tier -- the state of the
  // client files it fanned out beyond the store; for a repository, whether a
  // user tier exists on this machine at all, since Claude Code will prefer
  // its copy of a same-named command (D7 in the CS-04 architecture).

  console.log("");
  if (scope === "user") {
    console.log(`  Scope: user — ${targetDir}`);
    const health = await inspectUserTierFanout(dirname(targetDir), manifest.fanout);
    console.log(
      `  Client files: ${health.total} (${health.byClient.codex} ${FANOUT_CLIENT_LABELS.codex}, ${health.byClient.claude} ${FANOUT_CLIENT_LABELS.claude})`,
    );
    if (health.missing.length > 0 || health.customized.length > 0) {
      const parts: string[] = [];
      if (health.missing.length > 0) parts.push(`${health.missing.length} missing`);
      if (health.customized.length > 0) parts.push(`${health.customized.length} customized`);
      console.log(
        `  ! ${parts.join(", ")} — \`spell update --user\` regenerates missing files; customized files are never overwritten.`,
      );
    }
  } else {
    // ARC-045 decision 4 / CS-05: a repository that opted out says so on
    // this line, because it explains why it carries no spell files of its
    // own -- and, when the store is gone, why no client can find a spell.
    const spellScope = effectiveSpellScope(manifest);
    console.log(spellScope === "user" ? "  Scope: repo (spells: user tier)" : "  Scope: repo");
    const store = userTierRoot();
    try {
      const userManifest = await readManifest(store);
      console.log(`  User tier: v${userManifest.version} at ${store} (spell status --user)`);
    } catch {
      if (spellScope === "user") {
        console.log(
          `  ! User tier: not installed at ${store} — this repository expects it for every spell. Run \`spell init --user\` (\`spell doctor\` explains).`,
        );
      }
      // Otherwise: no user tier on this machine (or an unreadable one --
      // `spell doctor` reports that); nothing to add here.
    }
  }

  // ─── Version footer ────────────────────────────────────────────────────────

  console.log("");

  // A null `latest` means the lookup gave no answer: no feed URL, or a
  // registry that could not be reached or did not name a latest version.
  // Say so. The manifest's version is not the latest published one, and
  // printing it here would report a failed check as a successful one.
  const latestStr = versions.latest ?? "unable to check";

  let footer = `  Installed: ${versions.cli}  Latest: ${latestStr}`;

  if (versionResult.updateAvailable) {
    footer += "  (spell update available)";
  }

  console.log(footer);

  // ─── Version-drift diagram (ARC-036 R8) ────────────────────────────────────
  // Axis A (repo-files vs installed CLI) needs no network call and is always
  // checkable. Axis B (installed CLI vs npm-latest) needs versionResult.latest,
  // which is null when the npm check failed — skip the diagram entirely in
  // that case rather than showing a partial, potentially misleading picture;
  // the "Latest: unable to check" footer above already covers that failure.
  if (versions.latest !== null) {
    const diagram = generateVersionDriftDiagram(
      versions.files,
      versions.cli,
      versions.latest,
    );

    if (diagram !== null) {
      console.log("");
      if (process.stdout.isTTY) {
        // Interactive terminal: a fenced Mermaid block doesn't render here —
        // print the same three readings as plain aligned text instead.
        console.log("  Version drift:");
        console.log(`    repo-files:    ${versions.files}`);
        console.log(`    installed-cli: ${versions.cli}`);
        console.log(`    latest (npm):  ${versions.latest}`);
      } else {
        // Piped (file, another tool, a captured PR body): emit the real
        // diagram so the redirected output is directly usable.
        console.log("```mermaid");
        console.log(diagram);
        console.log("```");
      }
    }
  }

  if (scope === "user") {
    console.log("");
    for (const line of VSCODE_USER_TIER_NOTE) console.log(`  ${line}`);
    console.log(`  ${CLAUDE_PRECEDENCE_NOTE}`);
  }
}

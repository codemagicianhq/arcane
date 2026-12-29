import { select, confirm, input } from "@inquirer/prompts";
import { lstat, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import chalk from "chalk";
import { offersAgentSetup } from "../config/profiles.js";
import {
  copyFile,
  describeLinkedEscapes,
  fileExists,
  hashFile,
  findLinkedEscapes,
  listDirectoryFiles,
} from "../modules/copier.js";
import {
  executeInstallPlan,
  planProfileInstall,
  type Clash,
  type InstalledFiles,
  type ProfilePlan,
} from "../modules/component-install.js";
import { stageHint } from "../modules/stage-hint.js";
import {
  readManifest,
  writeManifest,
  isValidSubjectRoot,
  ManifestNotFoundError,
} from "../modules/manifest.js";
import { getComponent, getProfile, listProfiles } from "../modules/registry.js";
import {
  CLAUDE_PRECEDENCE_NOTE,
  USER_FANOUT_PATHS,
  USER_TIER_COMPONENTS,
  VSCODE_USER_TIER_NOTE,
  componentForScope,
  componentForSpellScope,
  preferredSpellScope,
  describeFanoutOutcomes,
  spellIdFromStorePath,
  SPELL_FANOUT_CLIENTS,
  syncUserTierFanout,
  userTierRoot,
} from "../modules/user-tier.js";
import {
  printDryRun,
  printStep,
  printSuccess,
  printSection,
  printInfo,
  printNextStep,
  printWarning,
} from "../modules/banner.js";
import { runAgentsInit } from "../modules/agents.js";
import {
  askTrackingQuestions,
  hasManifestFlags,
  manifestFlagLine,
  resolveManifestFlags,
  ManifestFlagError,
} from "../modules/hub.js";
import {
  applyBlockedPushControls,
  hookInForce,
  installClosedPrWarningHook,
  describeConfigScope,
  ARCANE_HOOKS_DIR,
} from "../modules/push-safety.js";
import { installSecretsPrecommitHook } from "../modules/secrets-scan.js";
import {
  correctUnbornMasterDefault,
  ensureLocalPullRebase,
  inspectGitRepository,
} from "../modules/git.js";
import type {
  ArcaneManifest,
  ContentSensitivity,
  ExternalProvider,
  HubRole,
  InstallScope,
  InstalledComponent,
  Profile,
  RegistryComponent,
  PushPolicy,
  SpellInitOptions,
  TrackingMode,
} from "../types.js";

const VALID_PROFILES: Profile[] = ["full", "lite", "governance-only", "methodology", "docs"];

/** Menu glyph per profile. Falls back to 📋 for any profile not listed. */
const PROFILE_ICONS: Partial<Record<Profile, string>> = {
  full: "🧙",
  lite: "⚡",
  docs: "📖",
};

/** True for the capability-scoped spell components (see registry.ts). */
function isSpellComponent(name: string): boolean {
  return name.startsWith("spells-");
}

// ─── Category labels for preview ─────────────────────────────────────────────

interface ComponentGroup {
  icon: string;
  label: string;
  count: number;
}

function categorizeComponents(components: RegistryComponent[]): ComponentGroup[] {
  const groups: ComponentGroup[] = [];

  // Spells arrive as several capability components rather than one
  // monolith, and each carries a spell's canonical source plus its three
  // generated client shims (ARC-045 / CS-03), so count canonical files --
  // one per spell -- rather than components or shims.
  const spellFiles = components.filter((c) => isSpellComponent(c.name)).flatMap((c) => c.files);

  const spellCount = spellFiles.filter((f) => f.startsWith(".arcane/spells/")).length;
  if (spellCount > 0) {
    groups.push({ icon: "✨", label: "Spells (Copilot, Claude Code, Codex)", count: spellCount });
  }

  const governance = components.filter(
    (c) =>
      !isSpellComponent(c.name) &&
      c.name !== "venture-template" &&
      c.name !== "agent-definitions" &&
      c.files.some((f) => f.startsWith(".arcane/governance/")),
  );
  if (governance.length > 0) {
    groups.push({
      icon: "📋",
      label: "Governance Docs",
      count: governance.reduce((n, c) => n + c.files.length, 0),
    });
  }

  const agentDef = components.find((c) => c.name === "agent-definitions");
  if (agentDef) {
    groups.push({
      icon: "🛡️",
      label: "Agent Policies",
      count: agentDef.files.length,
    });
  }

  const templates = components.find((c) => c.name === "venture-template");
  if (templates) {
    groups.push({
      icon: "📄",
      label: "Templates",
      count: templates.files.length,
    });
  }

  return groups;
}

/**
 * Builds a hover description string for the profile selection menu.
 * Shows the category breakdown so users know what they're getting.
 */
function buildProfileDescription(components: RegistryComponent[], profile: Profile): string {
  const groups = categorizeComponents(components);
  const parts = groups.map((g) => `${g.icon} ${g.count} ${g.label}`);
  if (offersAgentSetup(profile)) {
    // Insert agent roles before governance docs (spells + agents first, then the rest)
    const govIndex = groups.findIndex((g) => g.label === "Governance Docs");
    parts.splice(govIndex >= 0 ? govIndex : parts.length, 0, "🤖 12 Agent Roles");
  }
  return "\n" + parts.join("\n");
}

// ─── Clashes and failures ────────────────────────────────────────────────────

/** How many clashes a refusal names before pointing at the dry run. */
const CLASH_LIMIT = 10;

function describeClash({ path, kind }: Clash): string {
  if (kind === "directory") return `"${path}" is a directory, and Arcane writes a file there.`;
  if (kind === "file") return `"${path}" is a file, and Arcane needs a directory there.`;
  if (kind === "link") return `"${path}" is a link, and Arcane writes a regular file there.`;
  return `"${path}" already exists and differs from Arcane's copy.`;
}

/** What to do about clashes; `--force` is offered only where it helps. */
function clashRemedy(clashes: Clash[]): string {
  return (
    "Move or rename what is named above, then run `spell init` again." +
    (clashes.some((c) => c.kind === "differs" || c.kind === "link")
      ? " Or pass --force to replace the files that differ, and links, with Arcane's copies (your " +
        "project documents, .gitignore and .gitattributes are never replaced)."
      : "")
  );
}

function refuseClashes(clashes: Clash[]): void {
  console.error();
  for (const clash of clashes.slice(0, CLASH_LIMIT)) console.error(`  ✗ ${describeClash(clash)}`);
  if (clashes.length > CLASH_LIMIT) {
    console.error(`  ✗ ...and ${clashes.length - CLASH_LIMIT} more (\`spell init --dry-run\` lists every one).`);
  }
  console.error(`  ✗ Init refused: nothing was installed. ${clashRemedy(clashes)}`);
  process.exit(1);
}

/** A clean error for a failed install, in place of a stack trace. */
function failInit(err: unknown, leftovers: string[]): void {
  console.error(`\n  ✗ Init failed: ${err instanceof Error ? err.message : String(err)}`);
  console.error(
    leftovers.length === 0
      ? "  ✗ Nothing was installed. Fix the cause, then run `spell init` again."
      : `  ✗ These files could not be put back: ${leftovers.join(", ")}. Check them, then run \`spell init\` again.`,
  );
  process.exit(1);
}

function printPlan({ plans, clashes }: ProfilePlan): void {
  const stopped = new Map(clashes.flatMap((c) => c.files.map((file) => [file, c] as const)));
  for (const plan of plans) {
    const kept = new Set(plan.kept.map((f) => f.file));
    for (const { file, state } of plan.files) {
      const clash = stopped.get(file);
      if (clash) printDryRun(`Would refuse: ${file} (${describeClash(clash)})`);
      else if (kept.has(file)) printDryRun(`Would keep: ${file} (yours)`);
      else if (state === "missing") printDryRun(`Would copy: ${file}`);
      else if (state === "identical") printDryRun(`Would adopt: ${file} (identical to Arcane's copy)`);
      else printDryRun(`Would overwrite: ${file}`);
    }
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

/**
 * Runs the `spell init` command.
 *
 * @param options  CLI flags (profile, force, dryRun)
 * @param targetDir  Directory to initialize (defaults to cwd in CLI)
 * @param assetsDir  Path to the bundled assets root (dist/assets/ in prod, src/assets/ in tests)
 * @param packageVersion  Current package version string (passed from CLI entry to avoid require path issues)
 */
export async function runInit(
  options: SpellInitOptions,
  targetDir: string,
  assetsDir: string,
  packageVersion: string,
): Promise<void> {
  // The user tier is a different install with a different shape -- see
  // runInitUser. `targetDir` is the store root (~/.arcane) in that case.
  if (options.user) {
    if (hasManifestFlags(options.manifestFlags)) {
      console.error(
        "\n  ✗ The manifest-question flags describe a repository; the user tier has none of those fields.\n",
      );
      process.exit(1);
      return;
    }
    await runInitUser(options, targetDir, assetsDir, packageVersion);
    return;
  }

  // Validate profile option if provided
  if (options.profile && !VALID_PROFILES.includes(options.profile)) {
    throw new Error(
      `Invalid profile "${options.profile}". Valid options: ${VALID_PROFILES.join(", ")}`,
    );
  }

  // PRD D-02: validated before anything is written. A fresh install has no
  // recorded answers, so a valid flag always applies.
  let flags: Partial<ArcaneManifest> = {};
  try {
    flags = resolveManifestFlags(options.manifestFlags, {}, join(targetDir, ".arcane.json"));
  } catch (err) {
    if (!(err instanceof ManifestFlagError)) throw err;
    console.error(`\n  ✗ ${err.message}\n`);
    process.exit(1);
    return; // guard: process.exit is mocked in tests
  }

  // Check if already initialized
  try {
    await readManifest(targetDir);
    console.log(chalk.hex("#a855f7")(`\n  ✦ Arcane v${packageVersion}\n`));
    console.log('Already initialized. Run "spell update" to update existing files.');
    if (hasManifestFlags(options.manifestFlags)) {
      console.log("Pass the same manifest-question flags to `spell update` to record them here.");
    }
    return;
  } catch (err) {
    if (!(err instanceof ManifestNotFoundError)) throw err;
    // ManifestNotFoundError = not initialized — proceed
  }

  console.log(chalk.hex("#a855f7")(`\n  ✦ Arcane v${packageVersion}\n`));

  // ── Git-state checks (EF-05, EF-32) ─────────────────────────────────────
  // Never runs `git init` or creates a commit -- see
  // features/init-git-state-contract/PRD.md's "Design decision" section for
  // why that's declined rather than deferred. Only acts where it's provably
  // safe (an unborn repo has no commits to conflict with) or where the
  // operator already explicitly confirmed continuing (uncommitted changes).
  let repoNotFound = false;
  let repoHasCommits = false;
  if (!options.dryRun) {
    const gitState = await inspectGitRepository(targetDir);
    repoHasCommits = gitState.status !== "not-repository" && gitState.status !== "no-commits";

    if (gitState.status === "not-repository") {
      repoNotFound = true;
    } else {
      if (gitState.status === "no-commits") {
        const correction = await correctUnbornMasterDefault(targetDir);
        if (correction.corrected) {
          printInfo(
            `Repointed the unborn branch from "${correction.from}" to "${correction.to}" (avoids the Git for Windows default-branch trap).`,
          );
        } else if (correction.blockedReason === "target-unreadable") {
          printWarning(
            'This repo\'s "main" branch ref exists but could not be read (broken ref). Left the current branch alone — ' +
              "repointing onto an unreadable ref risks attaching your staged work to history Arcane cannot see. " +
              "Check `git for-each-ref refs/heads/main` before committing.",
          );
        }
      }

      if (gitState.status === "ready" && gitState.uncommittedChanges > 0) {
        printWarning(
          `This repo has ${gitState.uncommittedChanges} uncommitted change${gitState.uncommittedChanges === 1 ? "" : "s"}.`,
        );
        printInfo("Running spell init will add new files to your working tree.");
        console.log();
        if (process.stdin.isTTY) {
          const continueAnyway = await confirm({
            message: "Continue anyway?",
            default: true,
          });
          if (!continueAnyway) {
            console.log("\nCancelled. Commit or stash your changes first.");
            return;
          }
          console.log();
        } else if (options.force) {
          // Nobody to ask, and --force could replace work that git has no copy of.
          console.error(
            "  ✗ Init refused: nothing was installed. --force could replace uncommitted changes. " +
              "Commit or stash them, then run `spell init` again.",
          );
          process.exit(1);
          return;
        }
      }

      const rebaseResult = await ensureLocalPullRebase(targetDir);
      if (rebaseResult.action === "explicit-false-preserved") {
        printWarning(
          "This repo's pull.rebase is explicitly set to false, but Arcane's governance mandates rebase-and-fast-forward (see .arcane/governance/git-conventions.md). Left as-is since you set it explicitly.",
        );
      }
    }
  }

  // ── Step 1: Resolve profile (prompt if not provided) ───────────────────
  let profile: Profile = options.profile as Profile;
  if (!profile) {
    const profiles = listProfiles();
    profile = (await select({
      message: "Select an installation profile:\n",
      choices: profiles.map((p) => {
        const profileComponents = getProfile(p.id);
        return {
          value: p.id,
          name: `${PROFILE_ICONS[p.id] ?? "📋"}  ${p.displayName} — ${p.description}`,
          description: buildProfileDescription(profileComponents, p.id),
        };
      }),
    }));
  }

  // ── Step 2: Resolve components ─────────────────────────────────────────
  const profileComponents = getProfile(profile);

  // ── Step 2b: Spell scope (ARC-045 decision 4 / CS-05) ──────────────────
  // Asked here rather than beside the other manifest questions (Steps 5a-5e)
  // because it changes WHAT gets installed, not just what gets recorded: the
  // preview below and the copy loop both have to reflect it.
  //
  // Asked only when this machine actually has a user tier -- most do not, and
  // a question about a store that does not exist is noise -- and only in an
  // interactive install, the same gate every other manifest question uses.
  // The question is always asked; only which answer is pre-selected changes.
  // No on purpose unless this machine says otherwise (ARC-048): opting out is
  // committed to .arcane.json and inherited by every clone, so a shared or
  // team repository must not stop carrying its spells just because the machine
  // that happened to run `spell init` had a tier installed. An operator who
  // has decided for their own machine sets `default_spell_scope` in the store
  // and gets their answer pre-selected -- in NEW repositories only, since this
  // is read at init time and rewrites no existing manifest.
  let spell_scope: InstallScope | undefined;
  if (!options.profile && !options.dryRun) {
    let storeVersion: string | undefined;
    let preferred: InstallScope = "repo";
    try {
      const store = await readManifest(userTierRoot());
      storeVersion = store.version;
      preferred = preferredSpellScope(store);
    } catch {
      // No user tier on this machine (or an unreadable one) -- do not ask.
    }
    if (storeVersion !== undefined) {
      console.log();
      const useTier = await confirm({
        message: `This machine has an Arcane user tier (v${storeVersion}). Use it for this repository's spells instead of installing copies here?`,
        default: preferred === "user",
      });
      // Recorded either way, like the hub question: "asked and declined" is
      // worth telling apart from "predates the field".
      spell_scope = useTier ? "user" : "repo";
    }
  }
  const components = profileComponents.map((component) =>
    componentForSpellScope(component, spell_scope ?? "repo"),
  );

  // ── Step 2c: Linked directories (TODO.md, decided 2026-10-22) ──────────
  // Every file this profile installs, checked by real path before any is
  // written: a directory that a symlink or junction takes outside the target
  // directory refuses the whole install, each link named once, dry run
  // included. The per-write check in copier.ts is the backstop. The git-state
  // step above may already have set pull.rebase or repointed an unborn
  // branch, so the refusal says nothing was installed, not that nothing was
  // written.
  const plannedFiles: string[] = [];
  for (const component of components) {
    plannedFiles.push(...component.files);
    for (const dir of component.directories ?? []) {
      plannedFiles.push(...(await listDirectoryFiles(join(assetsDir, dir), dir)));
    }
  }
  const escapes = findLinkedEscapes(targetDir, plannedFiles);
  if (escapes.length > 0) {
    for (const line of describeLinkedEscapes(targetDir, escapes)) console.error(line);
    console.error(
      "  ✗ Init refused: nothing was installed. Arcane writes managed files only inside its target " +
        "directory: replace each link named above with a directory, then run `spell init` again.",
    );
    process.exit(1);
    return;
  }

  // ── Step 2d: Destinations that are already taken ───────────────────────
  // Every file is compared with what is there before any is written, so a
  // clash refuses the whole install instead of stopping part-way with no
  // manifest. A file identical to Arcane's is adopted; a project document or
  // ignore file (`skipExisting`) is always kept, --force or not.
  const planInstall = () => planProfileInstall(components, targetDir, assetsDir, options.force === true);
  let planned: ProfilePlan;
  try {
    planned = await planInstall();
  } catch (err) {
    failInit(err, []);
    return;
  }
  if (!options.dryRun && planned.clashes.length > 0) {
    refuseClashes(planned.clashes);
    return;
  }

  // ── Step 3: Preview what will be installed ─────────────────────────────
  const groups = categorizeComponents(components);

  console.log();
  printSection(`📦 Profile: ${profile}`);
  console.log();

  // Show agent setup as upcoming interactive step
  const hasAgents = offersAgentSetup(profile);

  // Build summary parts (same style as hover description)
  const previewParts = groups.map((g) => `${g.icon} ${g.count} ${g.label}`);
  if (hasAgents) {
    // Insert agent roles before governance docs
    const govIndex = groups.findIndex((g) => g.label === "Governance Docs");
    previewParts.splice(govIndex >= 0 ? govIndex : previewParts.length, 0, "🤖 12 Agent Roles");
  }
  console.log(`  ${previewParts.join(" · ")}`);

  console.log();

  // ── Step 4: Confirm (skip in non-interactive mode) ─────────────────────
  if (!options.dryRun && !options.profile) {
    const proceed = await confirm({
      message: "Proceed with installation?",
      default: true,
    });
    if (!proceed) {
      console.log("\nCancelled.");
      return;
    }
  }

  // ── Step 5: Dry run ────────────────────────────────────────────────────
  if (options.dryRun) {
    printPlan(planned);
    // Show what agent setup would install
    if (hasAgents) {
      const agentFiles = await import("node:fs").then((fsModule) =>
        fsModule.promises.readdir(join(assetsDir, "agents")),
      );
      const yamlFiles = agentFiles.filter((f) => f.endsWith(".yaml")).sort();
      printDryRun("Would run agent setup (interactive):");
      printDryRun("Would write: .arcane/agents.yaml");
      for (const f of yamlFiles) {
        printDryRun(`Would copy: .arcane/agents/${f}`);
      }
    }
    if (planned.clashes.length > 0) {
      printDryRun(`Would refuse the install, writing nothing. ${clashRemedy(planned.clashes)}`);
      process.exit(1);
      return;
    }
    const planCount = planned.plans.reduce((count, plan) => count + plan.toCopy.length, 0);
    printDryRun(`Would initialize with profile "${profile}" — ${planCount} files`);
    return;
  }

  // ── Step 5a: Hub question ───────────────────────────────────────────────
  // Explicit opt-in only -- never inferred from repo content (a `ventures/`
  // directory can legitimately exist in a consumer repo too). Written
  // explicitly either way so a future `spell update` retrofit wizard can
  // tell "asked and declined" apart from "predates this feature".
  let role: HubRole | undefined = flags.role;
  if (role === undefined && !options.profile) {
    console.log();
    const isHub = await confirm({
      message: "Will this repo manage other ventures as a hub? (idea books, spell-manifest promotion, venture registry)",
      default: false,
    });
    role = isHub ? "hub" : "consumer";
  }

  // ── Step 5b: Tracking-mode question (EF-14) ─────────────────────────────
  // governance-only/methodology profiles have no code-tracking surface --
  // default without asking, even under --profile (deterministic, no prompt
  // to skip). full/lite ask once, interactively only, mirroring the hub
  // question's own gating exactly -- a scripted full/lite install leaves
  // this unset, resolved later by spell update's retrofit wizard.
  let tracking_mode: TrackingMode | undefined;
  let external_provider: ExternalProvider | null | undefined;
  if (flags.tracking_mode !== undefined) {
    tracking_mode = flags.tracking_mode;
    external_provider = flags.external_provider ?? null;
  } else if (profile === "governance-only" || profile === "methodology" || profile === "docs") {
    tracking_mode = "internal";
    external_provider = null;
  } else if (!options.profile) {
    console.log();
    ({ tracking_mode, external_provider } = await askTrackingQuestions(targetDir));
  }

  // ── Step 5c: Subject shape (EF-07) ──────────────────────────────────────
  // Asked for the docs profile only. Other profiles describe code or a
  // venture portfolio, where "what is this repo about" is already answered by
  // business_root or by the code itself; a docs/records repo is the case where
  // the repository IS one subject and nothing currently expresses that.
  // Interactive only, like every other manifest question.
  let subject_root: string | null | undefined = flags.subject_root;
  if (subject_root === undefined && profile === "docs" && !options.profile) {
    console.log();
    const shape = await select({
      message: "What does this repository hold?",
      choices: [
        {
          value: "root",
          name: "One subject, at the repository root (documents sit alongside Arcane's files)",
        },
        { value: "subdir", name: "One subject, in its own directory" },
        { value: "portfolio", name: "Several subjects or ventures (decide per-document later)" },
      ],
    });
    if (shape === "root") {
      // "." is deliberate, not a placeholder: it lets an existing archive come
      // under governance without being restructured first (EF-07 / MH-02).
      subject_root = ".";
    } else if (shape === "subdir") {
      const answer = await input({
        message: "Directory holding the subject's documents:",
        default: "docs",
        validate: (v) =>
          isValidSubjectRoot(v.trim() || "docs") ||
          "Must be a relative path inside the repository (no leading /, drive letter, or ..).",
      });
      subject_root = answer.trim() || "docs";
    }
    else if (shape === "portfolio") {
      // Explicit null, not unset: records that the question was asked and
      // answered, so spell update's retrofit doesn't put it again every run.
      subject_root = null;
    }
  }

  // ── Step 5d: Content sensitivity (EF-12) ────────────────────────────────
  // Asked on every interactive install, not just docs: a code repo can hold
  // sensitive records too. Declared once for the whole repository -- per-file
  // detection is unreliable for general documents, which is why the docs-mode
  // PRD rejects scanning as a primary mechanism.
  let content_sensitivity: ContentSensitivity | undefined = flags.content_sensitivity;
  if (content_sensitivity === undefined && !options.profile) {
    console.log();
    content_sensitivity = (await select({
      message: "How should agents treat this repository's contents?",
      choices: [
        { value: "standard", name: "Standard — agents may quote contents in journals and decisions" },
        {
          value: "sensitive",
          name: "Sensitive — agents reference documents by path, never transcribe them",
        },
      ],
      default: "standard",
    })) as ContentSensitivity;
  }

  // ── Step 5e: Push policy (EF-09) ────────────────────────────────────────
  // Default "open" — strictly additive, so every existing repository and every
  // scripted install behaves exactly as before. Asked interactively only.
  let push_policy: PushPolicy | undefined = flags.push_policy;
  if (push_policy === undefined && !options.profile) {
    console.log();
    push_policy = (await select({
      message: "Should this repository be allowed to push to a remote?",
      choices: [
        { value: "open", name: "Yes — normal repository" },
        { value: "guarded", name: "Sensitive, but keep push working — remind me instead" },
        {
          value: "blocked",
          name: "No — block pushes (a pre-push hook plus a disabled push URL)",
        },
      ],
      default: "open",
    })) as PushPolicy;
  }

  // ── Step 6: Copy files and write the manifest ──────────────────────────
  // After the setup questions, so cancelling one has written nothing, and
  // planned again because answering took time. Both writes stand or fall
  // together. (Agent setup, step 7, adds to a finished install.)
  const installedComponents: InstalledComponent[] = [];
  const kept: string[] = [];
  const leftovers: string[] = [];
  const manifestFile = join(targetDir, ".arcane.json");
  let createsManifest = false;
  let copied: InstalledFiles | undefined;
  let manifest: ArcaneManifest;
  try {
    planned = await planInstall();
    if (planned.clashes.length > 0) {
      refuseClashes(planned.clashes);
      return;
    }
    const toCopy = planned.plans.flatMap((plan) => plan.toCopy);
    copied = await executeInstallPlan({ toCopy }, targetDir, { leftovers });
    for (const plan of planned.plans) {
      const files = plan.toCopy.map((f) => f.file);
      const fileHashes = Object.fromEntries(files.map((file) => [file, copied!.fileHashes[file]]));
      installedComponents.push({ name: plan.component.name, files, installedVersion: packageVersion, fileHashes });
      kept.push(...plan.kept.map((f) => f.file));
    }
    manifest = {
      version: packageVersion,
      profile,
      installedAt: new Date().toISOString(),
      components: installedComponents,
      ...(spell_scope ? { spell_scope } : {}),
      ...(role ? { role } : {}),
      ...(tracking_mode ? { tracking_mode, external_provider } : {}),
      ...(subject_root !== undefined ? { subject_root } : {}),
      ...(content_sensitivity ? { content_sensitivity } : {}),
      ...(push_policy ? { push_policy } : {}),
    };
    createsManifest = await lstat(manifestFile).then(
      () => false,
      () => true,
    );
    await writeManifest(targetDir, manifest);
  } catch (err) {
    if (createsManifest) await rm(manifestFile, { force: true }).catch(() => leftovers.push(".arcane.json"));
    leftovers.push(...((await copied?.rollback()) ?? []));
    failInit(err, leftovers);
    return;
  }

  // Show compact category summary (not 60 individual file paths)
  for (const group of groups) {
    printStep(`${group.icon} ${group.count} ${group.label}`);
  }
  if (kept.length > 0) {
    printInfo(`Kept your existing files, unchanged${options.force ? " (--force never replaces them)" : ""}: ${kept.join(", ")}`);
  }

  printSuccess(`Initialized with profile "${profile}" — ${copied.files.length} files installed`);

  // A scripted install leaves unflagged questions unset (PRD D-02): say which,
  // and the exact line that answers them.
  const flagLine = options.profile ? manifestFlagLine(manifest) : undefined;
  if (flagLine) {
    printInfo("Some setup questions were left unanswered. Answer them without a prompt with:");
    for (const line of flagLine) printInfo(`  ${line}`);
  }

  // ── Push-safety controls (EF-09 R2/R3/R4/R7) ────────────────────────────
  // Wrapped: a failure here must not surface as a raw stack trace after
  // "Initialized successfully", leaving a manifest that says "blocked" while
  // the operator believes they are protected.
  // Names of the hooks now in place, for the commit hint.
  const hooks: string[] = [];
  if (push_policy === "blocked" || push_policy === "guarded") {
    try {
      if (push_policy === "blocked") {
        const controls = await applyBlockedPushControls(targetDir, {
          emit: (m) => (m.level === "warning" ? printWarning(m.text) : printInfo(m.text)),
        });
        if (hookInForce(controls.hook)) hooks.push("pre-push");
        // A flag-driven, non-interactive init must not read as success while
        // the recorded block is only partly in force (ARC-034 decision 5).
        if (!hookInForce(controls.hook) || controls.urls.some((u) => u.status === "failed")) {
          printWarning(
            'push_policy is recorded as "blocked", but the block is not fully in force. Resolve the ' +
              "cause above, then run `spell block-push`; `spell doctor` shows exactly what is missing.",
          );
          process.exitCode = 1;
        }
      } else {
        printInfo(
          "Marked as push-guarded. No technical control was installed — check the remote is the " +
            "one you intend before pushing. `spell doctor` will keep reminding you.",
        );
      }
    } catch (err) {
      printWarning(
        `Could not fully apply push-safety controls: ${err instanceof Error ? err.message : String(err)}. ` +
          `The manifest records push_policy: "${push_policy}", but this repository may not actually be ` +
          "protected. Run `spell doctor` to see exactly what is and isn't in place.",
      );
    }
  }

  // ── Closed-PR push warning (ARC-035 decision 4) ─────────────────────────
  // Every tier except "blocked" gets this: a "blocked" repo already refuses
  // every push outright and has no use for a warning about which PR it
  // would have gone to (installing here would also silently downgrade that
  // stronger control, since both share the "pre-push" hook slot). Wrapped
  // the same way as the blocks above -- a failure here must not surface as
  // a raw stack trace after "Initialized successfully".
  if (push_policy !== "blocked") {
    try {
      const hook = await installClosedPrWarningHook(targetDir);
      if (hook.status === "installed" || hook.status === "already-ours") hooks.push("pre-push");
      if (hook.status === "installed") {
        printInfo("Installed a pre-push hook that warns when the current branch's PR is already closed or merged.");
      }
      // Other outcomes (refused-*, already-ours) mirror the blocking hook's
      // own install path and are silent here on purpose: this hook is a
      // convenience warning, not a security control, so a refusal doesn't
      // leave the repository in a worse-than-before state the way a silently
      // skipped block would -- `spell doctor` still surfaces the refusal
      // reason for the shared hooks-path collision case.
    } catch {
      // Never let this convenience warning's own failure surface as a raw
      // stack trace after "Initialized successfully" -- it is strictly
      // additive, so a failure here means the repo is exactly as protected
      // as it was before this block ran, not less.
    }
  }

  // ── Secrets pre-commit hook (ARC-037 decision 2) ────────────────────────
  // Deliberately push_policy-independent: every profile gets this, since
  // credential leakage is a risk regardless of whether history may reach a
  // remote. Mandatory, not an interactive question -- see secrets-scan.ts's
  // own reasoning for why. Wrapped the same way as the push-safety block
  // above: a failure here must not surface as a raw stack trace after
  // "Initialized successfully".
  try {
    const hook = await installSecretsPrecommitHook(targetDir);
    if (hook.status === "installed" || hook.status === "already-ours") hooks.push("pre-commit");
    if (hook.status === "installed") {
      printInfo("Installed a pre-commit hook that scans staged content for leaked credentials.");
    } else if (hook.status === "refused-unreadable-config") {
      printWarning(
        "Did not install the secrets pre-commit hook: git could not report the current " +
          "core.hooksPath (unreadable config, or a git too old for `--show-scope`).",
      );
    } else if (hook.status === "refused-default-hooks") {
      printWarning(
        `Did not install the secrets pre-commit hook: this repository has hooks in git's default ` +
          `directory (${hook.hooks.join(", ")}). Setting core.hooksPath would silently stop them ` +
          `running. Move them under \`${ARCANE_HOOKS_DIR}\` yourself and re-run.`,
      );
    } else if (hook.status === "refused-foreign-hooks-path") {
      printWarning(
        `Did not install the secrets pre-commit hook: core.hooksPath is already "${hook.existing}" ` +
          `(${describeConfigScope(hook.scope)}), so another hook manager owns it.`,
      );
    }
    // "already-ours": nothing to report, matches the prior install exactly.
  } catch (err) {
    printWarning(
      `Could not install the secrets pre-commit hook: ${err instanceof Error ? err.message : String(err)}. ` +
        "Run `spell doctor --leaks` directly to scan on demand instead.",
    );
  }

  // ── Step 7: Offer agent setup (for full and lite profiles) ─────────────
  let agentFiles: string[] = [];
  let agentsConfigured = false;
  if (hasAgents && !options.profile) {
    console.log();
    try {
      const setupAgents = await confirm({
        message: "🤖 Set up your agent team? (names, roles, AI tool configs)",
        default: true,
      });

      if (setupAgents) {
        agentFiles = await runAgentsInit({}, targetDir, assetsDir);
        agentsConfigured = true;
      }
    } catch (err) {
      // Everything else is installed: Ctrl-C here skips the agents, not the next steps.
      if (!(err instanceof Error && err.name === "ExitPromptError")) throw err;
      printInfo("Skipped agent setup. The rest of the install is complete.");
    }
  }

  // ── Step 8: Print next steps ───────────────────────────────────────────
  console.log();
  printSection("🚀 Next steps");
  console.log();
  let step = 1;

  if (!agentsConfigured && profile !== "governance-only") {
    printNextStep(step++, "Run `spell agents init` to set up your agent team");
  }
  if (agentsConfigured) {
    printNextStep(
      step++,
      "Edit .arcane/agents.yaml to customize roles → `spell agents sync` to regenerate AI tool configs",
    );
  }
  if (profile !== "governance-only") {
    printNextStep(
      step++,
      "Review .arcane/governance/ docs and customize for your project",
    );
  }
  if (repoNotFound) {
    printNextStep(
      step++,
      'Initialize Git for this project: `git init -b main` (avoids defaulting to "master" on systems where that\'s the system default)',
    );
  }
  const wroteGitattributes = installedComponents.some((c) => c.files.includes(".gitattributes"));
  if (wroteGitattributes && repoHasCommits) {
    printWarning(
      "Installed .gitattributes, which normalizes text to LF. In a repository with history, files " +
        "committed with CRLF can show as modified once Git renormalizes them (for example after " +
        "`git add --renormalize .`). Review and commit that as its own change.",
    );
  }
  const written = [...installedComponents.flatMap((c) => c.files), ".arcane.json", ...agentFiles];
  for (const hook of hooks) {
    // Absent here when targetDir is a subdirectory: hooks sit at the repository root.
    if (await fileExists(join(targetDir, ARCANE_HOOKS_DIR, hook))) written.push(`${ARCANE_HOOKS_DIR}/${hook}`);
  }
  try {
    const { args, ignored, nested } = await stageHint(targetDir, written, !repoNotFound);
    for (const [files, why] of [[ignored, "Git-ignored"], [nested, "inside another Git repository, commit them there"]] as const) {
      const more = files.length > 3 ? ` and ${files.length - 3} more` : "";
      if (files.length > 0) printWarning(`Left out of the command below (${why}): ${files.slice(0, 3).join(", ")}${more}.`);
    }
    if (args.length > 0) printNextStep(step++, `Commit the new files: git add ${args.join(" ")}`);
  } catch {
    printWarning("Could not work out what to stage. Review `git status` before committing.");
  }
  console.log();
}

// ─── spell init --user ────────────────────────────────────────────────────────

/**
 * `spell init --user` (ARC-045 decision 3 / CS-04). `storeRoot` is `~/.arcane`,
 * resolved by the CLI entry. Deliberately none of the repository ceremony
 * above: no profile (the tier is spells-only and un-profiled), no git-state
 * checks (the store is not a repository), none of the manifest questions
 * (hub role, tracking mode, sensitivity and push policy describe a
 * repository), no hooks, no agent setup. Copies the canonical spells into the
 * store through the same copier and hash record a repository install uses,
 * fans the user-level shims out to the clients' home directories, and records
 * both in the store manifest so `update`/`status`/`uninstall --user` know
 * exactly what Arcane wrote -- and nothing else.
 */
async function runInitUser(
  options: SpellInitOptions,
  storeRoot: string,
  assetsDir: string,
  packageVersion: string,
): Promise<void> {
  if (options.profile) {
    throw new Error(
      '"--profile" does not apply to "--user": the user tier always installs every spell and nothing else.',
    );
  }
  if (hasManifestFlags(options.manifestFlags)) {
    throw new Error(
      'The manifest-question flags do not apply to "--user": they describe a repository, and the user tier is not one.',
    );
  }

  try {
    await readManifest(storeRoot);
    console.log(chalk.hex("#a855f7")(`\n  ✦ Arcane v${packageVersion}\n`));
    console.log(
      `Already initialized (user tier at ${storeRoot}). Run "spell update --user" to update it.`,
    );
    return;
  } catch (err) {
    if (!(err instanceof ManifestNotFoundError)) throw err;
  }

  console.log(chalk.hex("#a855f7")(`\n  ✦ Arcane v${packageVersion}\n`));

  // The store's parent is the home directory by construction (userTierRoot),
  // and the fan-out paths are relative to it.
  const homeDir = dirname(storeRoot);
  const components = USER_TIER_COMPONENTS.map((name) =>
    componentForScope(getComponent(name), "user"),
  );
  const spellIds = components
    .flatMap((c) => c.files)
    .map((file) => spellIdFromStorePath(file))
    .filter((id): id is string => id !== undefined);

  printSection(`📦 User tier — ${storeRoot}`);
  console.log();
  console.log(
    `  ✨ ${spellIds.length} Spells → ${storeRoot}/spells/  ·  🔗 ${spellIds.length * 2} client files → ~/.agents/skills (Codex, Copilot), ~/.claude/commands (Claude Code)`,
  );
  console.log();

  // Every destination is looked at before any is written: `uninstall --user`
  // leaves an edited spell behind, and this must refuse it rather than stop
  // half-way with no manifest. An identical file is adopted.
  const adopted = new Set<string>();
  const clashes: string[] = [];
  if (!options.force) {
    for (const component of components) {
      for (const file of component.files) {
        const destination = join(storeRoot, file);
        if (!(await fileExists(destination))) continue;
        const source = join(assetsDir, component.sourceOverrides?.[file] ?? file);
        const same = await hashFile(destination).then(
          async (hash) => hash === (await hashFile(source)),
          () => false, // a directory, say
        );
        if (same) adopted.add(file);
        else clashes.push(file);
      }
    }
  }
  if (clashes.length > 0) {
    const remedy =
      "Move or rename what is named above, then run `spell init --user` again. " +
      "Or pass --force to replace it with Arcane's copy.";
    if (options.dryRun) {
      for (const file of clashes) printDryRun(`Would refuse: ${storeRoot}/${file} (differs from Arcane's copy)`);
      printDryRun(`Would refuse the install, writing nothing. ${remedy}`);
      return;
    }
    for (const file of clashes) console.error(`  ✗ "${storeRoot}/${file}" already exists and differs from Arcane's copy.`);
    console.error(`  ✗ Init refused: nothing was installed. ${remedy}`);
    process.exit(1);
    return;
  }

  if (options.dryRun) {
    for (const component of components) {
      for (const file of component.files) printDryRun(`Would copy: ${file}`);
    }
    // The store does not exist yet in a dry run, so the shims cannot be
    // rendered from it; list the paths and flag the one thing that would
    // change the outcome -- a same-named file already there, which the real
    // run leaves alone rather than claiming.
    for (const id of spellIds) {
      for (const client of ["codex", "claude"] as const) {
        const relativePath = USER_FANOUT_PATHS[client](id);
        if (await fileExists(join(homeDir, relativePath))) {
          printDryRun(`Would leave alone (exists, not written by Arcane): ~/${relativePath}`);
        } else {
          printDryRun(`Would write: ~/${relativePath}`);
        }
      }
    }
    printDryRun(
      `Would initialize the user tier — ${spellIds.length} spells, ${spellIds.length * 2} client files`,
    );
    return;
  }

  const installedComponents: InstalledComponent[] = [];
  let fileCount = 0;
  for (const component of components) {
    const installedFiles: string[] = [];
    const fileHashes: Record<string, string> = {};
    for (const file of component.files) {
      const srcPath = join(assetsDir, component.sourceOverrides?.[file] ?? file);
      // The store follows its directory links: only the operator can make
      // one in a home directory (TODO.md, decided 2026-10-22).
      fileHashes[file] = await copyFile(srcPath, storeRoot, file, {
        force: options.force || adopted.has(file),
        followDirectoryLinks: true,
      });
      installedFiles.push(file);
      fileCount++;
    }
    installedComponents.push({
      name: component.name,
      files: installedFiles,
      installedVersion: packageVersion,
      fileHashes,
    });
  }

  const fanout = await syncUserTierFanout({ homeDir, storeRoot, spellIds, fallbackDir: assetsDir, ownedClients: SPELL_FANOUT_CLIENTS });

  const manifest: ArcaneManifest = {
    version: packageVersion,
    // The tier is un-profiled; "full" records the profile its component set
    // is drawn from, and every command reads `scope` before `profile`.
    profile: "full",
    installedAt: new Date().toISOString(),
    components: installedComponents,
    scope: "user",
    fanout: fanout.record,
  };
  await writeManifest(storeRoot, manifest, { followLinks: true });

  printStep(`✨ ${fileCount} Spells installed to ${storeRoot}/spells/`);
  for (const line of describeFanoutOutcomes(fanout.outcomes)) {
    if (line.startsWith("!")) printWarning(line.slice(2));
    else printStep(`🔗 ${line}`);
  }
  printSuccess(
    `Initialized the user tier — ${fileCount} spells, ${Object.keys(fanout.record).length} client files recorded`,
  );

  console.log();
  printSection("🧭 Clients");
  console.log();
  for (const line of VSCODE_USER_TIER_NOTE) printInfo(line);
  printInfo(CLAUDE_PRECEDENCE_NOTE);

  console.log();
  printSection("🚀 Next steps");
  console.log();
  printNextStep(1, "Reload VS Code, and start a fresh Codex or Claude Code session, so the pickers see the new files");
  printNextStep(2, "`spell status --user` shows the tier; `spell update --user` refreshes it after upgrading the CLI");
  console.log();
}

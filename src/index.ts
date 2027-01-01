import { Command } from "commander";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
// The package's own package.json is read in one place, for the version here
// and the registry in modules/version-check.ts alike.
import { packageJson as pkg } from "./package-info.js";
import { runInit } from "./commands/init.js";
import { runAdd } from "./commands/add.js";
import { runUpdate } from "./commands/update.js";
import { importCopilot, importHandoff } from "./commands/handoff.js";
import { localSchedule, readinessTemplate, securityTemplate } from "./modules/security-template.js";
import { refreshInventory, securityLine } from "./modules/security.js";
import { runStatus } from "./commands/status.js";
import { listCiPathCandidates, runCiPathFilters, type CiFilterOptions } from "./commands/ci-path-filters.js";
import { runState } from "./commands/state.js";
import { runUninstall } from "./commands/uninstall.js";
import { runDoctor } from "./commands/doctor.js";
import { runGrantCheck } from "./commands/grant.js";
import { runWardCli } from "./commands/ward.js";
import { runUnblockPush } from "./commands/unblock-push.js";
import { runBlockPush } from "./commands/block-push.js";
import { defaultLoginDeps, runLogin } from "./commands/login.js";
import { runLogout } from "./commands/logout.js";
import { runWhoami } from "./commands/whoami.js";
import { runReport } from "./commands/report.js";
import {
  runPresenceEnd,
  runPresenceMcp,
  runPresenceReport,
  runPresenceServe,
  runPresenceSessions,
  runPresenceStatus,
  runPresenceStop,
} from "./commands/presence.js";
import { agentsTargetDir, runAgentsInit, runAgentsList, runAgentsSync } from "./modules/agents.js";
import { printWelcome } from "./modules/banner.js";
import { userTierRoot } from "./modules/user-tier.js";
import type {
  Profile,
  AgentInitOptions,
  AgentProfileId,
  InstallScope,
  ManifestFlags,
  NamingStrategy,
  AgentSyncOptions,
} from "./types.js";

/**
 * Resolved path to the bundled assets directory.
 * Points to src/assets/ during tests (vitest runs source directly) and
 * dist/assets/ in the published package (tsup bundles to dist/index.js).
 * Can be overridden via ARCANE_ASSETS_DIR env var for testing the built binary.
 */
export const ASSETS_DIR =
  process.env["ARCANE_ASSETS_DIR"] ??
  join(dirname(fileURLToPath(import.meta.url)), "assets");

const program = new Command();

/**
 * ARC-045 decision 3 / CS-04: `--user` points init/update/status/uninstall
 * at the per-user tier (`~/.arcane`) instead of the current repository. One
 * description string, so the four commands describe the same thing.
 */
const FORCE_DESCRIPTION = "Replace files that differ from Arcane's; never your project documents or ignore files";

const USER_FLAG_DESCRIPTION =
  "Operate on the per-user tier at ~/.arcane — spells shared by every repository on this machine, fanned out to ~/.agents/skills (Codex, Copilot) and ~/.claude/commands (Claude Code)";

/**
 * The same flag on `spell agents`, which moves a different set of files: the
 * roster and its rendered agent files, not spells.
 */
const USER_TIER_AGENTS_DESCRIPTION =
  "Operate on the per-user tier at ~/.arcane — one agent roster shared by every repository on this machine, rendered to ~/.copilot/agents (VS Code agent modes)";

function targetDirFor(opts: { user?: boolean }): string {
  return opts.user ? userTierRoot() : process.cwd();
}

/**
 * PRD D-02: one flag per manifest question, on both `init` and `update`, so a
 * harness can finish setup without a terminal. A flag answers an unset
 * question or tightens push_policy; it never loosens push_policy, which stays
 * `spell unblock-push`'s job (ARC-034 decision 6).
 */
function withManifestFlags(command: Command): Command {
  return command
    .option("--role <role>", "Answer the hub question: hub | consumer")
    .option("--tracking-mode <mode>", "Answer the tracking question: internal | external (external needs --external-provider)")
    .option("--external-provider <provider>", "With --tracking-mode external: ado | github | jira | other")
    .option("--content-sensitivity <level>", "Answer the content question: standard | sensitive")
    .option(
      "--push-policy <policy>",
      "Answer the push question: open | guarded | blocked. Can tighten a recorded policy, never loosen it (use `spell unblock-push`)",
    )
    .option("--subject-root <path>", "Answer the subject question with a directory (docs profile)");
}

function manifestFlagsFrom(opts: ManifestFlags): ManifestFlags {
  return {
    role: opts.role,
    trackingMode: opts.trackingMode,
    externalProvider: opts.externalProvider,
    contentSensitivity: opts.contentSensitivity,
    pushPolicy: opts.pushPolicy,
    subjectRoot: opts.subjectRoot,
  };
}

program
  .name("spell")
  .description("Arcane framework CLI — scaffold and manage governance files")
  .version(pkg.version)
  .action(async () => {
    // Commander routes an unrecognized subcommand here too (no root
    // `.arguments()` is declared, so it doesn't emit `command:*`) — the only
    // way to tell "no subcommand" from "an unrecognized one" is the leftover
    // positional args.
    if (program.args.length > 0) {
      const [attempted] = program.args;
      console.error(`spell: unrecognized command '${attempted}'`);
      console.error();
      console.error(
        `Spells are prompts, not CLI commands — run /spell-${attempted} in your agent client.`,
      );
      console.error();
      console.error("Real CLI commands:");
      for (const cmd of program.commands) {
        console.error(`  ${cmd.name().padEnd(14)} ${cmd.description()}`);
      }
      process.exitCode = 1;
      return;
    }
    // Bare `spell` with no subcommand — show the welcome (banner + real repo
    // state + Spell Loop), then the command reference.
    await printWelcome(pkg.version, process.cwd());
    program.outputHelp();
  });

withManifestFlags(
  program
    .command("init")
    .description("Scaffold Arcane framework files into the current repository")
    .option("--profile <profile>", "Profile: full | lite | methodology | docs | governance-only")
    .option("--force", FORCE_DESCRIPTION)
    .option("--dry-run", "Preview what would be installed without making changes")
    .option("--user", USER_FLAG_DESCRIPTION),
)
  .action(
    async (opts: { profile?: string; force?: boolean; dryRun?: boolean; user?: boolean } & ManifestFlags) => {
      await runInit(
        {
          profile: opts.profile as Profile | undefined,
          force: opts.force,
          dryRun: opts.dryRun,
          user: opts.user,
          manifestFlags: manifestFlagsFrom(opts),
        },
        targetDirFor(opts),
        ASSETS_DIR,
        pkg.version,
      );
    },
  );

program
  .command("add <components...>")
  .description("Add one or more components to an existing Arcane installation, in order; stops at the first failure")
  .option("--force", FORCE_DESCRIPTION)
  .option("--dry-run", "Preview what would be added without making changes")
  .action(
    async (
      components: string[],
      opts: { force?: boolean; dryRun?: boolean },
    ) => {
      await runAdd(
        components,
        { force: opts.force, dryRun: opts.dryRun },
        process.cwd(),
        ASSETS_DIR,
        pkg.version,
      );
    },
  );

withManifestFlags(
  program
    .command("update")
    .description("Update installed components to the current package version")
    .option("--dry-run", "Preview what would be updated without making changes")
    .option(
      "--prune",
      "Also delete orphaned managed files (tracked before this update, no longer part of any current component). Hash-checked: an edited file is reported, never silently deleted",
    )
    .option("--user", USER_FLAG_DESCRIPTION)
    .option(
      "--add-new",
      "Also install the components your profile gained since your install (never an initOnly component, never over an existing file). Without it a terminal asks and a script installs nothing",
    )
    .option(
      "--default-scope <scope>",
      "With --user: remember repo | user as the answer `spell init` pre-selects for NEW repositories on this machine. Never rewrites an existing repository, and the question is still asked",
    ),
)
  .action(async (opts: { dryRun?: boolean; prune?: boolean; user?: boolean; addNew?: boolean; defaultScope?: string } & ManifestFlags) => {
    if (opts.defaultScope !== undefined) {
      if (!opts.user) {
        console.error(
          "\n  ✗ --default-scope applies to the user tier only. It records a preference in" +
            "\n    ~/.arcane, not in a repository. Re-run it as:" +
            "\n\n      spell update --user --default-scope " + opts.defaultScope + "\n",
        );
        process.exit(1);
      }
      if (opts.defaultScope !== "repo" && opts.defaultScope !== "user") {
        console.error(
          "\n  ✗ --default-scope takes repo or user, not: " + opts.defaultScope + "\n",
        );
        process.exit(1);
      }
    }
    await runUpdate(
      {
        dryRun: opts.dryRun,
        prune: opts.prune,
        user: opts.user,
        addNew: opts.addNew,
        manifestFlags: manifestFlagsFrom(opts),
        ...(opts.defaultScope === undefined
          ? {}
          : { defaultScope: opts.defaultScope as InstallScope }),
      },
      targetDirFor(opts),
      ASSETS_DIR,
      pkg.version,
    );
  });

const security = program.command("security").description("Inspect local security coverage");

security.command("refresh-feed <stage>")
  .description("Prepare a fresh candidate, check that two candidates agree, or promote an approved digest")
  .option("--github-cli", "Use the active gh login for github.com during collection")
  .option("--a <candidate>", "With agree: absolute path of the first candidate, named <sha256>.json")
  .option("--b <candidate>", "With agree: absolute path of the second, independently collected candidate")
  .action(async (stage: string, options: { githubCli?: boolean; a?: string; b?: string }) => {
    const { collectorToken, CollectorAuthError } = await import("./modules/security-auth.js");
    if (stage === "agree") {
      const { agreeFeed, Disagreement } = await import("./modules/security-refresh.js");
      try {
        console.log(JSON.stringify(await agreeFeed(process.cwd(), options.a ?? "", options.b ?? "")));
      } catch (error) {
        // A disagreement reports its category and counts only. No package name, version or path is printed.
        console.log(JSON.stringify(error instanceof Disagreement
          ? { status: "disagreed", category: error.category, ...error.counts }
          : { status: "disagreed", category: "unreadable" }));
        process.exitCode = 1;
      }
      return;
    }
    try {
      if ((options.a ?? options.b) !== undefined) throw new Error("Agree only");
      if (options.githubCli && stage !== "prepare") throw new Error("Collection only");
      const { refreshFeed } = await import("./modules/security-refresh.js");
      const result = await refreshFeed(process.cwd(), stage, {
        inbox: process.env.ARCANE_SECURITY_INBOX ?? "",
        digest: process.env.ARCANE_SECURITY_CATALOG_SHA256 ?? "",
        catalog: process.env.ARCANE_SECURITY_CATALOG ?? "",
        token: collectorToken(Boolean(options.githubCli), process.env.ARCANE_SECURITY_GITHUB_TOKEN),
        approved: process.env.ARCANE_SECURITY_EXPORT_SHA256 ?? "",
        feed: process.env.ARCANE_SECURITY_FEED ?? "",
      });
      console.log(JSON.stringify(result));
    } catch (error) {
      if (error instanceof CollectorAuthError) console.error(error.message);
      else console.error("Refresh failed. Check stage, trusted paths, catalog, approval and freshness. Stop downstream checks.");
      process.exitCode = 1;
    }
  });

security.command("prepare-export")
  .description("Prepare a local advisory export for independent approval from an approved public catalog")
  .option("--github-cli", "Use the active gh login for github.com during collection")
  .action(async (options: { githubCli?: boolean }) => {
    const { collectorToken, CollectorAuthError } = await import("./modules/security-auth.js");
    try {
      const { prepareExport } = await import("./modules/security-export.js");
      const result = await prepareExport(process.cwd(), {
        catalog: process.env.ARCANE_SECURITY_CATALOG ?? "",
        digest: process.env.ARCANE_SECURITY_CATALOG_SHA256 ?? "",
        destination: process.env.ARCANE_SECURITY_EXPORT ?? "",
        token: collectorToken(Boolean(options.githubCli), process.env.ARCANE_SECURITY_GITHUB_TOKEN),
      });
      console.log(JSON.stringify(result));
    } catch (error) {
      if (error instanceof CollectorAuthError) console.error(error.message);
      else console.error("Export preparation failed. Verify catalog approval, protected paths, credentials and source coverage.");
      process.exitCode = 1;
    }
  });

security.command("import-feed")
  .description("Convert an independently approved offline npm advisory export")
  .action(async () => {
    try {
      const { importFeed } = await import("./modules/security-import.js");
      const summary = await importFeed(process.cwd(), process.env.ARCANE_SECURITY_EXPORT ?? "",
        process.env.ARCANE_SECURITY_FEED ?? "", process.env.ARCANE_SECURITY_EXPORT_SHA256 ?? "");
      console.log(JSON.stringify(summary));
    } catch {
      console.error("Feed import failed. Check protected paths, approved digest, freshness and complete source records.");
      process.exitCode = 1;
    }
  });

security.command("template <provider>")
  .description("Print an inactive GitHub, Azure or local cron template")
  .option("--reviewer <tool>", "For github-pr-hosted: the reviewing tool, claude or codex", "claude")
  .option("--catalog <path>", "For github-feed: the catalog of public package names, a path on the default branch")
  .action(async (provider: string, opts: { reviewer: string; catalog?: string }) => {
    if (provider === "github-feed") {
      const { feedTemplate } = await import("./modules/security-template-hosted.js");
      try {
        process.stdout.write(feedTemplate(opts.catalog ?? "", pkg.version));
      } catch {
        console.error("Give the catalog as a path inside the repository, with --catalog.");
        process.exitCode = 2;
      }
      return;
    }
    if (provider === "github-pr-hosted") {
      if (opts.reviewer !== "claude" && opts.reviewer !== "codex") {
        console.error("Choose claude or codex as the reviewer.");
        process.exitCode = 2;
        return;
      }
      const { hostedGateTemplate } = await import("./modules/security-template-hosted.js");
      process.stdout.write(hostedGateTemplate(opts.reviewer, pkg.version));
      return;
    }
    if (provider === "local") {
      process.stdout.write(localSchedule());
      return;
    }
    if (provider === "github-pr" || provider === "azure-pr") {
      process.stdout.write(readinessTemplate(provider));
      return;
    }
    if (provider !== "github" && provider !== "azure") {
      console.error("Choose github, azure, github-pr, azure-pr, github-pr-hosted, github-feed or local.");
      process.exitCode = 2;
      return;
    }
    process.stdout.write(securityTemplate(provider));
  });

security.command("evidence")
  .description("Inspect cached coverage and protected root references without rescanning")
  .action(async () => {
    try {
      const { inspectEvidence } = await import("./modules/security-check.js");
      const report = await inspectEvidence(process.cwd(), process.env.ARCANE_SECURITY_STORE ?? "");
      console.log(JSON.stringify(report));
      if (report.summary.status !== "checked") process.exitCode = 1;
    } catch {
      console.error("Protected evidence missing, stale or invalid. Run spell security check daily.");
      process.exitCode = 1;
    }
  });

security.command("readiness")
  .description("Recheck committed PR evidence and report readiness as JSON (exit 0 ready, 1 blocked, 3 not set up)")
  .requiredOption("--base <sha>", "Current full target commit ID")
  .requiredOption("--head <sha>", "Current full source commit ID")
  .option("--branch <name>", "Source branch (required on detached CI checkouts)")
  .option("--merge-checkout", "Require the CI merge commit to have the exact base and head parents")
  .action(async (opts: { base: string; head: string; branch?: string; mergeCheckout?: boolean }) => {
    try {
      const { notSetUp, readiness } = await import("./modules/security-readiness.js");
      if (await notSetUp(process.cwd(), opts)) {
        console.log(JSON.stringify({
          ready: false, status: "not-set-up", blockers: ["not-set-up"],
          message: "The PR security check is not set up for this project, so nothing was checked.",
        }));
        process.exitCode = 3;
        return;
      }
      const result = await readiness(process.cwd(), {
        ...opts,
        repository: process.env.ARCANE_SECURITY_REPOSITORY ?? "",
        feed: process.env.ARCANE_SECURITY_FEED ?? "",
        store: process.env.ARCANE_SECURITY_STORE ?? "",
        mcpPolicy: process.env.ARCANE_SECURITY_MCP_POLICY,
        mcpDigest: process.env.ARCANE_SECURITY_MCP_POLICY_SHA256,
        privateFeed: process.env.ARCANE_SECURITY_PRIVATE_FEED,
        privateDigest: process.env.ARCANE_SECURITY_PRIVATE_FEED_SHA256,
        feedDigest: process.env.ARCANE_SECURITY_FEED_SHA256,
        reviews: process.env.ARCANE_SECURITY_REVIEWS,
      });
      console.log(JSON.stringify(result));
      if (!result.ready) process.exitCode = 1;
    } catch {
      // A project that declares the check but has no feed configured has not finished its setup.
      const { declaresCheck } = await import("./modules/security-setup.js");
      const unfinished = !process.env.ARCANE_SECURITY_FEED?.trim() && await declaresCheck(process.cwd());
      console.log(JSON.stringify({
        ready: false, blockers: ["invalid-revision-or-unavailable-evidence"],
        ...(unfinished ? { message: "This project declares the check but no feed is configured. Run `spell security setup verify` to see what is missing." } : {}),
      }));
      process.exitCode = 1;
    }
  });

security.command("setup").description("Check the setup of the hosted pull request gate")
  .command("verify")
  .description("Report each requirement of the hosted gate as met, not met or cannot check from here. Makes no network request (exit 0 when nothing checked is missing)")
  .option("--facts <file>", "A JSON object of what you read from the provider: visibility, plan, event_policy, environment, environment_branch_limit, token, required_check, feed_run_age_hours")
  .option("--ref <revision>", "The commit to read the committed files from. Use the default branch", "HEAD")
  .action(async (opts: { facts?: string; ref: string }) => {
    const { InvalidFacts, readFacts, report, setupVerify } = await import("./modules/security-setup.js");
    try {
      const result = await setupVerify(process.cwd(), await readFacts(opts.facts), opts.ref);
      process.stdout.write(report(result));
      if (!result.ok) process.exitCode = 1;
    } catch (error) {
      console.error(error instanceof InvalidFacts ? error.message + "." : "The committed files could not be read. Run this in the project's checkout.");
      process.exitCode = 2;
    }
  });

security.command("report")
  .description("Find a private offline security report, browse history, or save a standalone audit")
  .option("--pr <number>", "Latest review of this pull request on the selected branch")
  .option("--branch <name>", "Look up a different branch in the same protected store")
  .option("--summary", "Read saved security attention for this branch without opening or creating anything")
  .option("--history", "Rebuild and show the private history index")
  .option("--compare", "Compare the latest result to the previous comparable review")
  .option("--template", "Print an empty audit form as JSON without reading any project data")
  .option("--save <file>", "Save a structured standalone audit from a private absolute path")
  .option("--print-path", "Explicitly print the private report URL for a local caller")
  .option("--open", "Open the local HTML in the default browser")
  .action(async opts => {
    const { runReportCommand } = await import("./commands/security-report.js");
    await runReportCommand(opts);
  });

const securityReview = security.command("review").description("Check a PR security review's answer and record its outcome");

securityReview.command("check")
  .description("Check a reviewing model's answer, write its findings as SARIF, and print only the verdict, scope and four counts")
  .option("--base <sha>", "Require hosted check statuses for this target and --commit, or verify local evidence with --binding")
  .option("--binding <digest>", "Match private evidence to this local readiness binding (with --reviewer)")
  .option("--reviewer <reference>", "Unique local review run, reused at recording (with --binding)")
  .requiredOption("--answer <file>", "The model's answer, one JSON object")
  .requiredOption("--sarif-out <file>", "Where to write the findings as SARIF 2.1.0")
  .option("--root <dir>", "Directory the pull request was checked out in, removed from the front of finding paths")
  .option("--commit <sha>", "Head commit the findings belong to (with --ref and --upload-out)")
  .option("--ref <ref>", "Git ref the findings belong to, such as refs/pull/12/head")
  .option("--upload-out <file>", "Where to write the request body for GitHub's code scanning upload")
  .action(async (opts: { base?: string; binding?: string; reviewer?: string; answer: string; sarifOut: string; root?: string; commit?: string; ref?: string; uploadOut?: string }) => {
    const { runCheck, AnswerRefused } = await import("./modules/security-review-check.js");
    try {
      process.stdout.write(await runCheck(opts));
    } catch (error) {
      // Nothing of the answer is printed. A refusal carries only its own fixed wording, on stderr, so
      // that a workflow appending stdout to its outputs receives nothing.
      console.error(error instanceof AnswerRefused ? "Refused: " + error.message : "Refused: the answer could not be checked");
      process.exitCode = 1;
    }
  });

securityReview.command("record")
  .description("Record a review verdict for the evaluator's current binding, and write its public ledger record")
  .requiredOption("--base <sha>", "Current full target commit ID")
  .requiredOption("--head <sha>", "Current full source commit ID")
  .option("--branch <name>", "Source branch (required on detached CI checkouts)")
  .option("--merge-checkout", "Require the CI merge commit to have the exact base and head parents")
  .requiredOption("--pr <number>", "Pull request number")
  .requiredOption("--binding <digest>", "The binding the readiness command reported for this change")
  .requiredOption("--scope <scope>", "Reviewed scope: focused or full")
  .requiredOption("--verdict <verdict>", "pass, fail, incomplete or overridden")
  .requiredOption("--counts <critical,high,medium,low>", "Finding counts by severity, four whole numbers")
  .option("--override-reason <reason>", "false-positive or accepted-risk (only with the overridden verdict)")
  .option("--ci-approved", "The maintainer approved this head commit's change to the declared CI definition")
  .requiredOption("--author-access <access>", "The author's access to the repository: write or outside")
  .requiredOption("--tool <tool>", "Reviewing tool: claude, codex, copilot or other")
  .requiredOption("--place <place>", "Where the review ran: ci, cloud or local")
  .requiredOption("--reviewer <reference>", "Run or session reference: 8 to 128 letters, digits and _ . : -")
  .option("--report-input <file>", "Optional protected audit details for the private report only")
  .requiredOption("--ledger-out <file>", "Absolute path to write the public ledger record to")
  .action(async (opts: {
    base: string; head: string; branch?: string; mergeCheckout?: boolean; pr: string; binding: string; scope: string;
    verdict: string; counts: string; overrideReason?: string; ciApproved?: boolean; authorAccess: string; tool: string; place: string;
    reviewer: string; ledgerOut: string; reportInput?: string;
  }) => {
    const { recordReview, Refusal } = await import("./modules/security-review.js");
    try {
      const { reportInput, ...gate } = opts;
      let decision: import("./modules/security-ledger.js").LedgerRecord | undefined;
      const result = await recordReview(process.cwd(), {
        ...gate,
        repository: process.env.ARCANE_SECURITY_REPOSITORY ?? "",
        feed: process.env.ARCANE_SECURITY_FEED ?? "",
        store: process.env.ARCANE_SECURITY_STORE ?? "",
        mcpPolicy: process.env.ARCANE_SECURITY_MCP_POLICY,
        mcpDigest: process.env.ARCANE_SECURITY_MCP_POLICY_SHA256,
        privateFeed: process.env.ARCANE_SECURITY_PRIVATE_FEED,
        privateDigest: process.env.ARCANE_SECURITY_PRIVATE_FEED_SHA256,
        feedDigest: process.env.ARCANE_SECURITY_FEED_SHA256,
        reviews: process.env.ARCANE_SECURITY_REVIEWS,
      }, record => { decision = record; });
      console.log(JSON.stringify(result));
      try {
        const { afterRecording } = await import("./commands/security-report.js");
        await afterRecording(process.cwd(), decision, reportInput);
      } catch {
        console.error("Review recorded. Private report writer unavailable.");
      }
    } catch (error) {
      // Only a Refusal's own fixed wording is printed. Anything else could carry a path or input.
      console.log(JSON.stringify({ recorded: false, reason: error instanceof Refusal ? error.message : "could not record the review" }));
      process.exitCode = 1;
    }
  });

security.command("ledger").description("Keep the public ledger of security reviews")
  .command("sync")
  .description("Copy the gate's ledger records from pull request comments into docs/security/reviews. Makes no network request")
  .requiredOption("--comments <file>", "A JSON list of {pr, author, body}: the comments of merged or closed pull requests, fetched by the caller")
  .action(async (opts: { comments: string }) => {
    try {
      const { ledgerSync } = await import("./modules/security-ledger-sync.js");
      const result = await ledgerSync(process.cwd(), opts.comments);
      console.log(JSON.stringify(result));
      if (result.skipped.length) process.exitCode = 1;
    } catch (error) {
      const { SyncStopped } = await import("./modules/security-ledger-sync.js");
      console.error("Ledger sync stopped. " + (error instanceof SyncStopped ? error.message : "The ledger could not be written") + ".");
      process.exitCode = 1;
    }
  });

security.command("coordinator")
  .description("Serve the protected weekly recovery coordinator on loopback")
  .action(async () => {
    try {
      const { coordinator, recoveryConfig } = await import("./modules/security-coordinator.js");
      const config = await recoveryConfig(process.env.ARCANE_SECURITY_RECOVERY ?? "", process.cwd());
      if (config.port !== undefined && (!Number.isInteger(config.port) || config.port < 0 || config.port > 65535)) throw new Error();
      const server = coordinator(config);
      server.on("error", () => { console.error("Coordinator unavailable."); process.exitCode = 1; });
      server.listen(config.port ?? 0, "127.0.0.1", () => {
        const address = server.address();
        if (address && typeof address === "object") console.log("http://127.0.0.1:" + address.port);
      });
    } catch { console.error("Invalid protected coordinator configuration."); process.exitCode = 1; }
  });

function securityInputs() {
  return {
    recovery: process.env.ARCANE_SECURITY_RECOVERY,
    ciRef: process.env.ARCANE_SECURITY_CI_REF, ciRevision: process.env.ARCANE_SECURITY_CI_REVISION,
    mcpPolicy: process.env.ARCANE_SECURITY_MCP_POLICY,
    mcpDigest: process.env.ARCANE_SECURITY_MCP_POLICY_SHA256,
    privateFeed: process.env.ARCANE_SECURITY_PRIVATE_FEED,
    privateDigest: process.env.ARCANE_SECURITY_PRIVATE_FEED_SHA256,
    feedDigest: process.env.ARCANE_SECURITY_FEED_SHA256,
    review: process.env.ARCANE_SECURITY_WEEKLY_REVIEW,
    reviewDigest: process.env.ARCANE_SECURITY_WEEKLY_REVIEW_SHA256,
    feed: process.env.ARCANE_SECURITY_FEED ?? "",
    store: process.env.ARCANE_SECURITY_STORE ?? "",
  };
}

security.command("standby")
  .description("Wait in the foreground and replace stalled weekly scans for this checkout")
  .action(async () => {
    try {
      const { standby } = await import("./modules/security-standby.js");
      await standby(process.cwd(), securityInputs(), console.log);
    } catch {
      console.error("Standby stopped. Check protected producer inputs and coordinator availability. Unfinished checks stay open.");
      process.exitCode = 1;
    }
  });

security.command("check <mode>")
  .description("Run daily or weekly checks with an approved local feed and protected evidence store")
  .action(async (mode: string) => {
    if (mode !== "daily" && mode !== "weekly") {
      console.error("Choose daily or weekly.");
      process.exitCode = 2;
      return;
    }
    try {
      const { checkSecurity } = await import("./modules/security-check.js");
      const result = await checkSecurity(process.cwd(), mode, securityInputs());
      console.log(securityLine(result.summary));
      if (result.changed) console.log(`New or changed findings: ${result.changed}. Review protected evidence.`);
      if (mode === "weekly") {
        console.log(`Reviewed separately: ${result.reviewed} flags, ${result.reviewedAssets} image assets.`);
        console.log(`Direct upgrades: ${result.compatible} compatible, ${result.major} major. Text files: ${result.textChecked} checked, ${result.textSkipped} excluded.`);
      }
      if (result.summary.status !== "checked") process.exitCode = 1;
    } catch (error) {
      console.error(error instanceof Error && error.name === "SecurityCheckBusyError"
        ? process.env.ARCANE_SECURITY_RECOVERY
          ? "Security check refused: the protected store is locked. Retry after the other check finishes. Leave the lock database in place."
          : "Security check refused: the protected store is locked by another check. Verify the other check has stopped before removing a stale lock."
        : "Security check failed. Verify Git, protected feed, store, MCP policy and weekly review settings.");
      process.exitCode = 1;
    }
  });

security
  .command("inventory")
  .description("Refresh local Node package and lockfile inventory without running audits")
  .action(async () => {
    try {
      const summary = await refreshInventory(process.cwd());
      console.log(securityLine(summary));
      if (summary.failed || summary.status === "stale") process.exitCode = 1;
    } catch {
      console.error("Security inventory failed. Check the Git revision and local cache permissions.");
      process.exitCode = 1;
    }
  });

program
  .command("status")
  .description("Show installed components and check for updates")
  .option("--user", USER_FLAG_DESCRIPTION)
  .action(async (opts: { user?: boolean }) => {
    await runStatus(targetDirFor(opts), pkg.version, { user: opts.user });
  });

// ─── spell state ──────────────────────────────────────────────────────────────
// ARC-044 decision 1: the files-first state contract. Derived, never
// authoritative; deterministic; no network unless --online.

program
  .command("state")
  .description("Export this repository's Arcane state as one JSON document (package schema: dist/assets/schemas/state.schema.json)")
  .option("--json", "Print the document to stdout (required; `spell status` is the human view)")
  .option(
    "--online",
    "Also look up the latest published arcane-cli version and this branch's open pull request (gh / az). Off by default: a plain run makes no network request",
  )
  .option(
    "--include-local-paths",
    "Hub only: add each registered repository's clone path on this machine. Other machines' paths are never exported",
  )
  .action(async (opts: { json?: boolean; online?: boolean; includeLocalPaths?: boolean }) => {
    await runState(process.cwd(), pkg.version, opts);
  });

const handoff = program.command("handoff")
  .description("Recover a session handoff from a chat export");

for (const [name, description, importer] of [
  ["import", "Preview a handoff from a Copilot, Claude Code, or Codex transcript", importHandoff],
  ["import-copilot", "Preview a recovered Next Session Handoff from a VS Code Copilot chat export", importCopilot],
] as const) {
  handoff.command(name + " <export-file>")
    .description(description)
    .option("--write", "Replace the handoff section in this checkout’s ai-context/system-prompt-context.md")
    .action((file: string, opts: { write?: boolean }) => {
      try { process.stdout.write(importer(process.cwd(), file, !!opts.write)); }
      catch (error) { program.error(error instanceof Error ? error.message : String(error)); }
    });
}

program
  .command("uninstall")
  .description("Remove the Arcane files you have not changed, and name the ones it keeps")
  .option("--yes", "Skip confirmation prompt")
  .option("--dry-run", "Preview what would be removed and kept without deleting files")
  .option("--user", USER_FLAG_DESCRIPTION)
  .action(async (opts: { yes?: boolean; dryRun?: boolean; user?: boolean }) => {
    await runUninstall({ yes: opts.yes, dryRun: opts.dryRun, user: opts.user }, targetDirFor(opts), ASSETS_DIR);
  });

program
  .command("block-push")
  .description("Enforce push_policy: blocked on this repository (pre-push hook + disabled push URLs); only ever tightens")
  .action(async () => {
    await runBlockPush(process.cwd());
  });

program
  .command("unblock-push")
  .description("Lift this repository's push block (interactive terminal only)")
  .action(async () => {
    await runUnblockPush(process.cwd());
  });

program
  .command("login")
  .description("Sign in to your Arcane account (browser by default; the session is kept in the OS keychain)")
  .option("--device-code", "Sign in from another device by typing a code; for machines with no browser")
  .option(
    "--insecure-storage",
    "Keep the session in a file under ~/.arcane instead of the OS keychain; protected only by your account's file permissions",
  )
  .action(async (opts: { deviceCode?: boolean; insecureStorage?: boolean }) => {
    await runLogin({ deviceCode: opts.deviceCode, insecureStorage: opts.insecureStorage }, defaultLoginDeps(ASSETS_DIR));
  });

program
  .command("logout")
  .description("Sign out on this machine: remove the stored session")
  .action(() => {
    runLogout();
  });

program
  .command("whoami")
  .description("Show who is signed in; exits 1 when signed out")
  .option("--verify", "Also check the session with the identity service")
  .action(async (opts: { verify?: boolean }) => {
    await runWhoami({ verify: opts.verify });
  });

program
  .command("doctor")
  .description("Check your environment for Arcane prerequisites")
  .option("--fix", "Create missing session continuity files, and remove a presence record whose service is gone")
  .option("--leaks", "Run only the on-demand secrets/credential scan (ARC-037), skipping the default checks")
  .action(async (opts: { fix?: boolean; leaks?: boolean }) => {
    await runDoctor(
      process.cwd(),
      { fix: opts.fix, leaks: opts.leaks, packageVersion: pkg.version },
      ASSETS_DIR,
    );
  });

// ─── spell ward ───────────────────────────────────────────────────────────────

program
  .command("ward")
  .description("Scan the repo for leaked identifiers -- third-party trademarks and the operator's own personal identifiers alike (T18)")
  .option(
    "--terms <terms>",
    "Comma-separated denylist terms, in addition to the built-in vendor-identifier list. Seed this from your OWN identity too, not just org/venture names -- usernames, machine names, and personal handles leak the same way a private venture name does (I1)",
  )
  .option(
    "--terms-file <path>",
    "Read denylist terms from a file instead of --terms, to avoid shell-history exposure (ARC-041). Same comma/newline-separated format as ARCANE_ORG_TOKENS.",
  )
  .option("--gate", "Exit non-zero if any leak is found (for CI)")
  .action(async (opts: { terms?: string; termsFile?: string; gate?: boolean }) => {
    await runWardCli(process.cwd(), opts);
  });

// ─── spell report ─────────────────────────────────────────────────────────────

program
  .command("report")
  .description(
    "Generate a program's Show Report (show-report.json + .html) from docs/plans/<slug>/PLAN.md, OPERATOR-QUEUE.md and the verification ledger -- offline, no network (ARC-042)",
  )
  .option("--plan <path>", "Report on one PLAN.md instead of auto-discovering docs/plans/*/PLAN.md")
  .option("--out <dir>", "Write show-report.{json,html} into this directory instead of next to the plan")
  .option(
    "--refresh",
    "Accepted for forward compatibility; external-data snapshotting is not implemented yet, so this regenerates from local sources",
  )
  .option(
    "--theme <mode>",
    "Force the in-page toggle's initial state: auto | light | dark (default auto, byte-for-byte unchanged). Pair with --out for a one-off themed copy so it doesn't overwrite the tracked show-report.html",
  )
  .action(async (opts: { plan?: string; out?: string; refresh?: boolean; theme?: string }) => {
    await runReport(process.cwd(), opts, ASSETS_DIR);
  });

// ─── spell agents ─────────────────────────────────────────────────────────────

const agentsCommand = program
  .command("agents")
  .description("Manage the portable agent system (init, sync, list)");

agentsCommand
  .command("init")
  .description(
    "Interactive agent roster setup — choose profile, naming strategy, and install definitions",
  )
  .option(
    "--profile <profile>",
    "Agent profile: base | full | custom",
  )
  .option(
    "--naming <strategy>",
    "Naming strategy: arcanos | generic | random | custom",
  )
  .option("--force", "Reinitialize even if roster already exists")
  .option("--dry-run", "Preview what would be created without writing files")
  .option("--user", USER_TIER_AGENTS_DESCRIPTION)
  .action(
    async (opts: {
      profile?: string;
      naming?: string;
      force?: boolean;
      dryRun?: boolean;
      user?: boolean;
    }) => {
      const scope: InstallScope = opts.user ? "user" : "repo";
      await runAgentsInit(
        {
          profile: opts.profile as AgentProfileId | undefined,
          naming: opts.naming as NamingStrategy | undefined,
          force: opts.force,
          dryRun: opts.dryRun,
          scope,
        } satisfies AgentInitOptions,
        agentsTargetDir(scope, process.cwd()),
        ASSETS_DIR,
      );
    },
  );

agentsCommand
  .command("sync")
  .description(
    "Regenerate all client instruction files from canonical agent definitions",
  )
  .option("--dry-run", "Preview what would be generated without writing files")
  .option("--no-openclaw", "Skip OpenClaw workspace output")
  .option("--no-copilot", "Skip Copilot output")
  .option("--no-claude", "Skip Claude output")
  .option("--no-codex", "Skip Codex output")
  .option("--user", USER_TIER_AGENTS_DESCRIPTION)
  .action(
    async (opts: {
      dryRun?: boolean;
      openclaw?: boolean;
      copilot?: boolean;
      claude?: boolean;
      codex?: boolean;
      user?: boolean;
    }) => {
      const scope: InstallScope = opts.user ? "user" : "repo";
      await runAgentsSync(
        {
          dryRun: opts.dryRun,
          openclaw: opts.openclaw,
          copilot: opts.copilot,
          claude: opts.claude,
          codex: opts.codex,
          scope,
        } satisfies AgentSyncOptions,
        agentsTargetDir(scope, process.cwd()),
        ASSETS_DIR,
      );
    },
  );

agentsCommand
  .command("list")
  .description("Show the current agent roster with assigned names and roles")
  .option("--user", USER_TIER_AGENTS_DESCRIPTION)
  .action(async (opts: { user?: boolean }) => {
    const scope: InstallScope = opts.user ? "user" : "repo";
    await runAgentsList(agentsTargetDir(scope, process.cwd()), scope);
  });

// ─── spell grant: read-only record checks (ARC-061) ──────────────────────────

program.command("grant")
  .description("Read-only run-grant record checks; operator consent and execution/platform gates remain")
  .command("check")
  .requiredOption("--id <id>", "Run grant ID")
  .requiredOption("--repository <repository>", "Exact repository identity recorded in scope")
  .requiredOption("--task <task>", "Exact approved task ID")
  .requiredOption("--branch <branch>", "Current source branch")
  .requiredOption("--action <action>", "Action to check (for example commit or complete-pr)")
  .action(runGrantCheck);

// ─── spell presence ───────────────────────────────────────────────────────────
// ARC-060: the local presence channel. Loopback only, observation only, memory
// only; nothing listens until the operator runs `serve`. No option takes a
// token, a host or a bind address.

const presenceCommand = program
  .command("presence")
  .description("The local presence channel: which session works on what, right now (ARC-060). Loopback only; nothing runs until `serve`");

presenceCommand
  .command("serve")
  .description("Run the presence service in the foreground on 127.0.0.1 until Ctrl+C or `spell presence stop`")
  .option("--port <port>", "Port on 127.0.0.1 (default 27226, or ARCANE_PRESENCE_PORT); 0 picks a free one")
  .option("--rotate", "Replace the token in ~/.arcane/presence/token; every subscriber must re-read it")
  .action(async (opts: { port?: string; rotate?: boolean }) => {
    await runPresenceServe(opts);
  });

presenceCommand
  .command("status")
  .description("Say whether a presence service is running and answering this machine's token (exit 0) or not (exit 1)")
  .action(async () => {
    process.exitCode = await runPresenceStatus();
  });

presenceCommand
  .command("sessions")
  .description("List the sessions the presence service holds: a table, or the GET /v0/sessions document with --json. Exit 1 when no channel answers")
  .option("--json", "Print the snapshot document as JSON instead of the table")
  .action(async (opts: { json?: boolean }) => {
    process.exitCode = await runPresenceSessions(opts);
  });

presenceCommand
  .command("stop")
  .description("Stop the presence service this machine recorded; exits 0 whether or not one was running")
  .action(async () => {
    process.exitCode = await runPresenceStop();
  });

function collectLine(value: string, previous: string[]): string[] {
  return [...previous, value];
}

// report and end never exit non-zero, a usage error included: a failing
// command inside a prompt-driven spell makes the session stop to debug it,
// which is the blocking the silence rule forbids (architecture D15).
const exitZero = (): never => process.exit(0);

presenceCommand
  .command("report")
  .description("Report this checkout's session to the presence service. Silent, exit 0, when no channel is configured; never blocks")
  .requiredOption("--status <status>", "working | waiting | blocked | idle")
  .option("--task <line>", "What the session is doing, in one line")
  .option("--spell <id>", "The spell running, e.g. spell-implement")
  .option("--message <line>", "A free one-line note; an empty value clears it")
  .option("--required-action <line>", "One open line of the Now tier of an Action required block, '<action> — <reason>'; repeat per line", collectLine, [])
  .option("--agent <slug>", "The roster agent this session reports as (a slug or an alias); default: the orchestrator")
  .option("--harness <id>", "claude-code | copilot | codex | openclaw | cron | other; default: detected, else other")
  .exitOverride(exitZero)
  .action(async (opts: { status: string; task?: string; spell?: string; message?: string; requiredAction: string[]; agent?: string; harness?: string }) => {
    const { requiredAction, ...rest } = opts;
    const run = await runPresenceReport(process.cwd(), { ...rest, requiredActions: requiredAction });
    process.exitCode = 0;
    if (run.timedOut) process.exit(0);
  });

presenceCommand
  .command("end")
  .description("End this checkout's session on the presence service. Silent, exit 0, when there is none")
  .exitOverride(exitZero)
  .action(async () => {
    const run = await runPresenceEnd(process.cwd());
    process.exitCode = 0;
    if (run.timedOut) process.exit(0);
  });

presenceCommand
  .command("mcp")
  .description("Serve the presence channel as an MCP server over stdio (two tools, two resources). Register it in your own client; Arcane writes no client configuration")
  .action(async () => {
    await runPresenceMcp();
  });

const ciFilter = program.command("ci-path-filters").description("Prepare and verify reviewed Azure Repos build path filters");
ciFilter.command("candidates").description("List tracked Arcane-owned paths for individual review").action(async () => {
  try { console.log(JSON.stringify(await listCiPathCandidates(process.cwd()), null, 2)); }
  catch { console.error("Could not list tracked paths"); process.exitCode = 1; }
});
for (const mode of ["prepare", "check", "apply", "create"] as const) {
  ciFilter.command(mode)
    .requiredOption("--reviewed <path>", "JSON array of reviewed exact tracked paths")
    .requiredOption("--pipeline <path>", "Azure pipeline YAML")
    .option("--org <url>", "Azure DevOps organization URL")
    .option("--project <name>", "Azure DevOps project")
    .option("--repository-id <id>", "Azure Repos repository GUID")
    .option("--branch <name>", "Target branch")
    .option("--build-policy-id <id>", "Full-build validation policy ID")
    .option("--build-id <id>", "Full-build definition ID")
    .option("--guard-policy-id <id>", "Independent unfiltered guard policy ID")
    .option("--guard-build-id <id>", "Independent guard build definition ID")
    .option("--confirm-policy-update", "Operator authorizes creating or updating the build policy")
    .action(async (opts: CiFilterOptions) => {
      const result = await runCiPathFilters(mode, process.cwd(), opts);
      // Filenames and subprocess data can be untrusted Azure Pipelines log input.
      const safeOutput = result.output.replace(/\r/g, "\\r").replace(/##(?=vso\[|\[)/gi, "# #");
      (result.ok ? console.log : console.error)(safeOutput);
      if (!result.ok) process.exitCode = 1;
    });
}

// Only parse argv when executed directly — not when imported in tests.
// Use realpathSync to resolve symlinks (e.g. npm global bin → dist/index.js).
import { realpathSync } from "node:fs";
if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await program.parseAsync(process.argv);
}

export { program };

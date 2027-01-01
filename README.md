<div align="center">

<h1 align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/arcane-lockup.svg">
  <img src="./assets/brand/arcane-lockup-light.svg" width="300" alt="Arcane">
</picture>
</h1>

**Cast spells to ship software** — the methodology layer for AI-assisted development.

AI agents can write your code; the Arcane framework gives them the discipline to *plan it, govern it, test it, review it, and **ship** it.*

**[arcaneai.net](https://arcaneai.net)**

[![npm version](https://img.shields.io/npm/v/arcane-cli?style=flat-square&color=6f9fd8&label=npm)](https://www.npmjs.com/package/arcane-cli)
[![npm downloads](https://img.shields.io/npm/dm/arcane-cli?style=flat-square&color=6f9fd8)](https://www.npmjs.com/package/arcane-cli)
[![CI](https://img.shields.io/github/actions/workflow/status/codemagicianhq/arcane/ci.yml?style=flat-square&branch=main&label=CI)](https://github.com/codemagicianhq/arcane/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-6f9fd8?style=flat-square)](./LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-6f9fd8?style=flat-square)](./CONTRIBUTING.md)
[![GitHub stars](https://img.shields.io/github/stars/codemagicianhq/arcane?style=flat-square&color=6f9fd8)](https://github.com/codemagicianhq/arcane/stargazers)

```bash
npm install -g arcane-cli   #  then:  spell init --profile full
```

[One real change](#one-real-change) · [Full quickstart](#full-quickstart) · [Who it's for](#who-arcane-is-for) · [How we build Arcane](#how-we-build-arcane) · [The Spell Loop](#the-spell-loop) · [What's in the box](#whats-in-the-box) · [Commands and profiles](#quick-start)

</div>

---

<div align="center">

**🔁 opinionated lifecycle** &nbsp;·&nbsp; **📜 <!--count:spells-->46<!--/count:spells--> spells** &nbsp;·&nbsp; **🤖 <!--count:agents-->12<!--/count:agents--> agents** &nbsp;·&nbsp; **⚖️ <!--count:governance-->25<!--/count:governance--> governance standards** &nbsp;·&nbsp; **📝 markdown-native** &nbsp;·&nbsp; **🔌 tested with Claude Code, GitHub Copilot and Codex · GitHub or Azure DevOps**

</div>

---

<div align="center">

<img src="./assets/arcane-cli.svg" alt="The Arcane CLI welcome — the lockup, tagline, and live repo status" width="800">

</div>

---

### One real change

Arcane's own installer printed a `git add` command that failed on a fresh repository, so nothing got
staged. We asked the agent to fix it with `spell-bug`. It wrote a test that failed first, then made the
change. A review in a new session asked for changes: the command could miss files, stage unrelated
edits and break on ignored folders. The agent fixed all three, each with a failing test first.

Turning it into a pull request turned up more cases where it still failed. Those were fixed too, and
the fix shipped in 1.33.1: [the pull request](https://github.com/codemagicianhq/arcane/pull/514).

<div align="center">
<img src="./assets/evidence/git-add-fix.png" width="800" alt="Terminal output of the same two tests run twice. On 1.32.0 both fail because git reports that a pathspec did not match any files. On 1.33.1 both pass.">
</div>

<sub>The same two tests before and after the fix. The image is drawn from the recorded output of a real run, and the commands in it reproduce the run in a clone after <code>npm ci</code>.</sub>

---

### Full quickstart

Try Arcane on one small change, a bug or a feature you can describe in two sentences, in a repository
you already work in. You need git, Node.js 20 or later, and an AI coding tool, signed in: Claude Code,
GitHub Copilot in VS Code or Codex. Commit or set aside your own work, then:

```bash
git switch -c try-arcane
npm install -g arcane-cli
spell init --profile full
git add -A
git commit -m "chore: add Arcane"
```

This adds Arcane's standards and spells to your repository as plain files, for all three tools. A spell
is a written set of instructions for one job, such as fixing a bug or reviewing a change, that your AI
coding tool follows when you type its name. An existing `README.md`, `TODO.md` or `.gitignore` is kept.
If another file is in the way, nothing is installed and `init` names the file.

1. Open the repository in your AI coding tool and check that it sees the spells: type `/spell-status` in
   Claude Code or Copilot chat, or `$spell-status` in Codex. The other spells are typed the same way.
2. For a bug, run `spell-bug` and say what you did, what you expected and what happened. For a small
   feature, run `spell-plan`, `spell-architect`, `spell-implement`, then `spell-test`.
3. Read the diff before you approve a commit.
4. Once the change is committed, start a new chat and run `spell-review the commits after "chore: add Arcane"`.
   Naming the commits keeps the files Arcane installed out of the review, and you don't need a pull
   request. If it saves no report, ask it to save one under `features/`.

**Try the workflow:** the [quickstart](https://arcaneai.net/docs/tutorials/quickstart) walks through the
install and your first spell. For the whole loop,
[your first Spell Loop](https://arcaneai.net/docs/tutorials/first-spell-loop) goes from a feature
description to an open pull request on a new practice project.

To back out before merging, switch to your own branch. If `git config core.hooksPath` then ends in
`.arcane/hooks`, run `git config --unset core.hooksPath`.

---

### Who Arcane is for

Developers using Claude Code, GitHub Copilot or Codex who want a change's plan, test results and review
to stay in the repository, not only in a chat window. When the work runs through the spells, your AI
coding tool writes them there, and closes a session with a journal entry and a handoff that the next
session reads first.

You may not need it if:

- you are writing a throwaway script;
- you want a tool that runs agents for you. Arcane does not run agents or call a model. Your AI coding
  tool does the work.

---

### How we build Arcane

Arcane is built with Arcane. Two places to check:

- **Why a decision was made.**
  [ARC-058: README demos are generated from the built CLI](DECISIONS.md#arc-058--readme-demos-are-generated-from-the-built-cli-as-animated-svg).
  The hand-recorded demos had fallen behind, showing 33 spells when there were 43. You can read what was
  chosen, what was rejected and why, and find the check that enforces it in
  [the CI workflow](.github/workflows/ci.yml) (`check:demos`).
- **What was tested before a release.** Version
  [1.24.0](https://github.com/codemagicianhq/arcane/releases/tag/v1.24.0): the
  [acceptance criteria](features/arcane-issues-478-485/PRD.md), the
  [run record](features/arcane-issues-478-485/run.md) and the
  [local review](features/arcane-issues-478-485/assessments/review-2026-11-18.md). They record that the
  packed build was installed and tried, that 3,158 tests passed with six skipped, and what was not
  exercised.

---

### See it in action

<details>
<summary><strong>⚡ Get started</strong> — one command, full methodology installed</summary>

<br>

<div align="center">
<img src="./assets/demo/spell-init.svg" alt="Animated terminal recording: spell init --profile full installs the spell library, governance docs, agent policies and templates into a fresh repository." width="800">
</div>

</details>

<details>
<summary><strong>🃏 Arcanos agents</strong> — assign the built-in persona roster</summary>

<br>

<div align="center">
<img src="./assets/demo/spell-agents-arcanos.svg" alt="Animated terminal recording: spell agents init picks the full roster and the Arcanos naming strategy, then spell agents list shows the named team." width="800">
</div>

</details>

<details>
<summary><strong>🎭 Custom agent names</strong> — name your team after any universe you own</summary>

<br>

<div align="center">
<img src="./assets/demo/spell-agents-custom.svg" alt="Animated terminal recording: spell agents init with the base profile and custom naming, typing a public-domain mythology name (Athena, Apollo, Thoth, Maat) for each role, then spell agents list." width="800">
</div>

</details>

---

### Scoped unattended runs

An operator can authorize a temporary run grant covering a repository, task,
branch prefix, explicit actions and expiry. `spell-full-cycle` and `spell-implement`
batch blocking questions and inspect platform policy before the operator leaves.
`spell grant check` checks the record without claiming to authenticate consent;
`spell doctor` lists grants and expiry. Commit and PR spells preserve push policy,
required checks and independent reviews, and close-session reports authority used.
See [.arcane/governance/agent-policies.md](.arcane/governance/agent-policies.md#temporary-run-grants-arc-061).

## The problem

AI coding agents are great at *generating code*. They're terrible at *shipping software*.

Ask one to "build a feature" and you get a pile of plausible code with no plan, no tests you trust, no review, no governance, and no repeatable path from idea to a merged, deployed change. The gap isn't code generation — it's **methodology**.

**The Arcane framework is that missing layer.** It's a structured, opinionated lifecycle — the **Spell Loop** — plus the governance, agent roles, and templates that make AI-driven development reproducible instead of chaotic. You stay in the driver's seat and cast `spell`s; the framework keeps the work on rails.

---

## The Spell Loop

One opinionated lifecycle. Each phase is a spell you cast — and the build→test→review core loops until the work actually passes.

<div align="center">
<img src="./assets/spell-loop.svg" alt="The Spell Loop — plan → architect → implement → test → review → ship" width="800">
</div>

```
/spell-plan → /spell-architect → [ /spell-implement → /spell-test → /spell-review ]* → /spell-ship
```

Plus session and operational spells — `/spell-open-session`, `/spell-close-session`, `/spell-commit-work`, `/spell-bug`, and more. Workflow spells are cast from your AI client as prompts; the `spell` CLI manages installation and the agent roster.

---

## What's in the box

The [release catalog](docs/spell-catalog.json) lists each top-level package asset
directory in `assetDirectories`. A `profile` entry supplies files to the listed
`spell init` profiles, including assets installed under a different name.
`optional-agent-setup` applies when the operator accepts agent setup during an
interactive install. `package-only` assets ship with the CLI and have no
`spell init` install path.

It isn't a prompt snippet — it's a full framework. Everything installs into your repo as plain, reviewable markdown. Each spell is authored once, in `.arcane/spells/`, and reaches Copilot, Claude Code and Codex through thin generated shims — one source of truth, no per-client copies to drift apart.

| Layer | What you get |
| --- | --- |
| 📜 **Spells** | **<!--count:spells-->46<!--/count:spells-->** prompt-driven workflows spanning the entire lifecycle — planning, architecture, implementation, testing, review, shipping, session management, and ops. |
| ⚖️ **Governance** | **<!--count:governance-->25<!--/count:governance-->** battle-tested standards as drop-in templates: git conventions, testing standards, CI/CD, threat model, ADR format, naming, security hardening, and more. |
| 🤖 **Agents** | **<!--count:agents-->12<!--/count:agents-->** ready-made agent personas with roles, clusters, and a gamified autonomy model — assign work and power levels per repo. |
| 🛠️ **CLI** | `spell init / add / update / status / uninstall` — install by profile or à la carte, and keep everything in sync as new versions ship. `spell report` turns a program's `PLAN.md` into a Show Report — a generated completion page — offline. |

<!-- arcane:start -->
<details>
<summary><b>📜 The full spell catalogue (46)</b></summary>

**Session** — `open-session` · `close-session` · `commit-work` · `status` · `arcane-version`
**Capture** — `save-idea` · `todo` · `feedback` · `suggest-feature` · `document` · `verification-ledger` · `brainstorm` · `explain-concept`
**Delivery** — `create-pull-request` · `sync-pull-request` · `address-review`
**Review** — `review` · `review-batch`
**Planning** — `plan` · `architect` · `scope` · `product-review`
**Build** — `implement` · `test` · `unattended-run` · `full-cycle` · `bug` · `bump` · `dotnet-expert` · `security-review` · `ship` · `enchant` · `generate-bot-icons` · `make-discoverable` · `scry` · `eas-store-deploy` · `compliance` · `app-store-accounts` · `parallel-workers` · `security-setup`
**Docs** — `adopt-docs`
**Venture** — `summon-venture` · `place-venture` · `manifest`
**Meta** — `present-arcane` · `check-drift`

</details>
<!-- arcane:end -->

<!-- arcane:governance:start -->
<details>
<summary><b>⚖️ The governance standards (25)</b></summary>

`git-conventions` · `testing-standards` · `framework-decisions` · `decision-documentation-standard` · `agent-work-queue-model` · `naming-conventions` · `agent-policies` · `threat-model` · `hardening-checklist` · `authentication-strategy` · `new-business-setup` · `agent-approved-paths` · `portable-bootstrap` · `development-methodology` · `cicd-standards` · `poc-management-pattern` · `product-excellence-standards` · `spell-authoring-standards` · `rca-process-standard` · `universal-agent-rules` · `records-conventions` · `external-verification-standards` · `web-discoverability-standards` · `mobile-release-standards` · `compliance-standards`

</details>
<!-- arcane:governance:end -->

---

## What the framework does

<!-- arcane:capabilities:start -->
Every line says how it holds, because a rule nobody checks should not read like one that is checked. *CLI:* the `spell` command, or a hook it installs, does it. *Spell step:* your AI client does it when the work runs through the spells. *Convention:* the standards ask for it; nothing checks it.

**The memory lives in your repository.**
- One command installs your standards into any repository: governance documents, spell prompts and agent definitions, with a manifest that records a hash of every file it placed. *CLI*
- Every session opens by rebuilding context from the repository and closes by writing a dated journal entry and a handoff the next session reads first. *Spell step*
- Drift is caught at session open, from decision ids that skip a number to installed files that differ from the framework's copies; high-severity drift stops the session until you decide. *Spell step*

**Your edits survive updates.**
- A file you edited is three-way merged with the new version, with conflict markers where the two disagree. Leftover files are reported, and removed only when you ask and only when a recorded hash, or for older installs git history, shows them untouched. *CLI*
- Updates refuse to run over uncommitted changes or outside a git repository. *CLI*

**Done means checked.**
- At close, every piece of background work is classified succeeded, failed, pending, dispatched or unverifiable; only "succeeded" may be called done. *Spell step*
- After a merge, the spell checks that each closed issue's change is actually in the merged diff. *Spell step*

**Gates that block, and gates that ask.**
- No commit without your approval in an interactive session: the spell shows the diff and the message, fingerprints that exact pair, and re-checks it right before committing. *Spell step*
- Blocked means blocked: a pre-push hook refuses, and every remote's push URL is pointed at a sentinel, so `--no-verify` does not help. A remote added later stays live until you re-apply the block; `spell doctor` names it. *CLI*

**Agents earn trust.**
- Define your agents once; the CLI writes them where Claude Code, GitHub Copilot and Codex each expect them. *CLI*
- Six trust levels per agent per repository, from spectator to archmage. From level four an agent may commit and merge on its own; below that, it queues a pull request for a person. *Spell step · Convention*
- Every agent commit made through the spells names its agent, model, model source and provider in trailers, and the approving person is the committer. *Spell step*

**What it does not do.**
- It does not run your agents or call an AI model. The spells are instructions your AI client follows; the CLI installs them, keeps them current and checks the repository.
- It does not intercept raw git. A commit you type by hand skips the spells' approval and test gates; any hook it installed still runs.
- The credential scan looks for known patterns: it can find a leak, never prove a commit is clean.
- The push controls stop an accidental push, not a determined operator.
<!-- arcane:capabilities:end -->

**[Everything the framework does](https://arcaneai.net/capabilities)**, by theme, labelled the same way.

---

## Meet the agents

Twelve legendary agents ship with Arcane — **the Arcanos**. Each is a **role** with a **code name**; within Arcane the two are aliases: summon `Merlin` or summon `the architect` and you get the same agent. Every namesake is public domain — golden-age stage magicians, myth, and classic literature. Run `spell agents init` and choose how they're named — the **Arcanos** roster below, plain **generic** role labels, **random** names, or your own **custom** universe.

<div align="center">
<table>
<tr>
<td align="center" width="25%"><img src="assets/agents/kellar.png" width="112" alt="Kellar"><br><b>Kellar</b><br><sub>the Maestro</sub><br><sub>Product Operations Manager</sub></td>
<td align="center" width="25%"><img src="assets/agents/merlin.png" width="112" alt="Merlin"><br><b>Merlin</b><br><sub>the Archmage</sub><br><sub>CTO · Architecture Lead</sub></td>
<td align="center" width="25%"><img src="assets/agents/alexander.png" width="112" alt="Alexander"><br><b>Alexander</b><br><sub>the Man Who Knows</sub><br><sub>Research &amp; Backlog Analyst</sub></td>
<td align="center" width="25%"><img src="assets/agents/custodio.png" width="112" alt="Custodio"><br><b>Custodio</b><br><sub>the Warden</sub><br><sub>Security Operations</sub></td>
</tr>
<tr>
<td align="center"><img src="assets/agents/lince.png" width="112" alt="Lince"><br><b>Lince</b><br><sub>the Unmasker</sub><br><sub>Quality &amp; Test Gates</sub></td>
<td align="center"><img src="assets/agents/lafayette.png" width="112" alt="Lafayette"><br><b>Lafayette</b><br><sub>the Conjuror</sub><br><sub>Full-Stack Developer</sub></td>
<td align="center"><img src="assets/agents/adelaide.png" width="112" alt="Adelaide"><br><b>Adelaide</b><br><sub>the Illusionist</sub><br><sub>Frontend Developer</sub></td>
<td align="center"><img src="assets/agents/mercurio.png" width="112" alt="Mercurio"><br><b>Mercurio</b><br><sub>the Swift</sub><br><sub>Mobile Developer</sub></td>
</tr>
<tr>
<td align="center"><img src="assets/agents/prospero.png" width="112" alt="Prospero"><br><b>Prospero</b><br><sub>the Stormcaller</sub><br><sub>CI/CD &amp; Infrastructure</sub></td>
<td align="center"><img src="assets/agents/circe.png" width="112" alt="Circe"><br><b>Circe</b><br><sub>the Charmweaver</sub><br><sub>Marketing Strategist</sub></td>
<td align="center"><img src="assets/agents/bess.png" width="112" alt="Bess"><br><b>Bess</b><br><sub>the Herald</sub><br><sub>Operations Communications</sub></td>
<td align="center"><img src="assets/agents/iris.png" width="112" alt="Iris"><br><b>Iris</b><br><sub>the Emissary</sub><br><sub>External Collaboration</sub></td>
</tr>
</table>
</div>

Use the roster as-is, rename them to your own universe, or define new roles entirely — it's just a starting point. <sub>Agent portraits © Code Magician LLC.</sub>

**A name is a label; the reference is the identity.** Each roster entry in `.arcane/agents.yaml` (roster `schema_version: 3`) carries a `ref` such as `arcane:agent:019a3f2c-7b1e-7d4a-9c0b-3e5f6a7b8c9d`, minted once and never changed, and a `slug` that every generated agent file is named from. Change an agent's `name` and its files keep their paths. The entry also records `aliases` (for example OpenClaw's `main`), `derived_from` (the bundled role it started as) and `binding`. A roster written by an older version is migrated by `spell agents sync`, which writes the same files as before; `spell agents sync --dry-run` shows the rewrite first. Two entries with the same reference, slug or OpenClaw workspace name are refused rather than rendered over each other ([ARC-059](DECISIONS.md#arc-059--agent-identity-opaque-typed-references-roster-v3-by-write-path-only-and-a-neutral-identity-export)).

---

## Quick start

```bash
# Install the CLI (binary is `spell`; `arcane` works too)
npm install -g arcane-cli

# Bootstrap the current repo with a governance profile
spell init

# Optional: set up the agent roster (Arcanos, generic, random, or custom names)
spell agents init

# Then cast workflow spells from your AI client, per the Spell Loop:
#   /spell-plan → /spell-architect → /spell-implement → /spell-test → /spell-review → /spell-ship

# Keep your installed governance current
spell status     # what's installed + available updates
spell update     # pull the latest

# When a program in docs/plans/<slug>/ has shipped, generate its Show Report -- offline
spell report     # writes docs/plans/<slug>/show-report.{json,html}
```

> **`spell` or `arcane`?** Both commands invoke the same CLI. `spell` ties to the Spell Loop; `arcane` is there for when you reach for the brand name. Use whichever you like.

Requires **Node.js 18+**.

### Move a session between Copilot, Claude Code, and Codex

Choose the conversation to recover and take its file to the receiving Arcane checkout.

| Source | File to use |
| --- | --- |
| VS Code Copilot | The JSON file saved by **Chat: Export Chat…**. |
| Claude Code | Run `/export chat.txt` in the session, or copy the session’s `<session-id>.jsonl` from `~/.claude/projects/<project>/`. JSONL preserves the distinction between messages and tool output. |
| Codex | Copy the session’s `rollout-…-<session-id>.jsonl` from `$CODEX_HOME/sessions/YYYY/MM/DD/` (default `~/.codex/sessions/`). |

Preview the handoff locally and check its excerpts for sensitive information. Add `--write` to update the **Next Session Handoff** section in `ai-context/system-prompt-context.md`.

```sh
spell handoff import /path/to/transcript
spell handoff import /path/to/transcript --write
```

Open a fresh chat in either of the other two clients in that checkout and invoke `spell-open-session`. The receiving client reads the active task, latest request, reported progress, and verification step. Historical approvals apply to their original session. Keep the raw transcript local. The existing `spell handoff import-copilot` command still accepts VS Code JSON.

### State export

One command answers "what is the state of this repository" for a program -- a cockpit, a mobile companion, another agent -- so nothing has to parse `.arcane.json`, `DECISIONS.md` or `TODO.md` itself:

```bash
spell state --json                       # one JSON document on stdout, nothing else; no network
spell state --json --online              # also the latest published arcane-cli and this branch's open pull request (gh / az)
spell state --json --include-local-paths # hub only: add this machine's clone path per registered repository
```

The document is derived, never authoritative, and deterministic: two runs differ only in `generated_at`. It carries versions and drift, git topology, the decision log, the TODO/IDEAS/DONE books (first lines and content-hash locators, never bodies), the journal index, the persisted configuration, a hub's venture registry, every feature PRD's status and the effective agent roster; a source that cannot be read becomes `null` plus a line in `warnings[]`. Trimmed:

```json
{
  "schema_version": "1.1.0",
  "generated_at": "2026-11-04T12:00:00.000Z",
  "generator": { "name": "arcane-cli", "version": "1.17.0" },
  "repository": { "root": "/home/dev/ordovica", "scope": "repo", "role": "consumer", "profile": "full" },
  "versions": { "files": "1.17.0", "cli": "1.17.0", "latest": null, "drift": { "files_behind_cli": false, "cli_behind_latest": null }, "components": [] },
  "git": { "branch": "sessions/2026-11-04-survey", "detached": false, "trunk": "main", "ahead": 2, "behind": 0, "uncommitted": 0,
           "remote": { "provider": "github", "url": "https://github.com/ordovica/survey.git" }, "worktrees": [{ "path": ".", "branch": "sessions/2026-11-04-survey" }], "pull_request": null },
  "indexes": { "decisions": [{ "id": "ADR-001", "title": "Geothermal survey cadence", "status": "Accepted", "date": "2026-10-01", "anchor": "adr-001--geothermal-survey-cadence" }], "todos": { "open": 1, "done": 0, "items": [] }, "ideas": null, "done": null, "journal": [] },
  "config": { "tracking_mode": "internal", "external_provider": null, "push_policy": "open", "role": null, "business_root": null, "spell_scope": null, "content_sensitivity": null },
  "registry": null, "features": [], "agents": null, "capabilities": { "observe": true, "actions": [] }, "warnings": []
}
```

The shape is the JSON Schema at [`src/assets/schemas/state.schema.json`](src/assets/schemas/state.schema.json) (`$id` `urn:arcane:state:v1`), shipped in the package as `dist/assets/schemas/state.schema.json`. The schema is additive-only after `1.0.0`: a field is never removed or retyped; a breaking change is a new major version and a new decision record ([ARC-044](DECISIONS.md#arc-044--client-architecture-files-first-state-contract-and-a-local-presence-channel)). The current version is `1.1.0`, which added each agent's identity fields (`ref`, `slug`, `aliases`, `derived_from`, `binding`; `null` when the roster on disk is version 2, as `agents.schema` says) and a top-level `capabilities` descriptor, `{ observe: true, actions: [] }` for this export ([ARC-059](DECISIONS.md#arc-059--agent-identity-opaque-typed-references-roster-v3-by-write-path-only-and-a-neutral-identity-export)).

To share an agent's display colors with consumers, add an optional `accent` pair to its roster entry in `agents.yaml`. Put `primary` and `secondary` under `accent` and quote six-digit hex strings such as `"#336699"`. `spell state --json` exposes the pair under `agents.entries[].accent` when present.

### Presence

`spell presence` is an optional, local presence channel: which session is working on what, right now, and whether it is waiting for you ([ARC-060](DECISIONS.md#arc-060--the-presence-channel-one-package-behind-spell-presence-a-loopback-contract-checkout-keyed-sessions-and-a-prompt-driven-reporting-convention); working name `arcane-mcp`). You start the service; nothing listens until you do. It binds `127.0.0.1` only, keeps sessions in memory only (stale after 90 s without a report, dropped after 24 h), writes nothing but its token and `server.json` under `~/.arcane/presence/`, and never writes a repository file. It is observation only: everything it holds is reconstructable from `spell state --json`, and no route, tool or event steers a session. Spells report through it with one fragment in `spell-open-session`, `spell-close-session`, `spell-commit-work` and `spell-implement`, and every spell's "Action required" block reports `waiting` with its open **Now** lines; with no service running they behave exactly as before. `spell-open-session` also lists the sessions reporting from the repository's other checkouts, and `spell doctor` has a "Presence service" row (`--fix` removes a `server.json` left by a service that is gone).

| Command | What it does |
| --- | --- |
| `spell presence serve [--port <n>] [--rotate]` | Runs the service in the foreground on `127.0.0.1` (port 27226, or `ARCANE_PRESENCE_PORT`) until Ctrl+C. `--rotate` replaces the token |
| `spell presence status` | Exit 0 when the service answers this machine's token, 1 otherwise |
| `spell presence sessions [--json]` | The sessions the service holds, as a table or as the `GET /v0/sessions` document; exit 1 when no channel answers |
| `spell presence stop` | Stops the recorded service; exit 0 either way |
| `spell presence report --status <s> [--task ...] [--required-action ...]` | Reports this checkout's session; silent and exit 0 with no service, never blocks |
| `spell presence end` | Ends this checkout's session |
| `spell presence mcp` | The same channel as an MCP server over stdio: tools `presence_report` and `presence_end`, resources `arcane://presence/sessions` and `arcane://presence/capabilities`, with update notifications on the sessions resource (`subscriptions/listen` on MCP 2026-07-28, `resources/subscribe` on earlier revisions) |

**The token** is `~/.arcane/presence/token` (`0600` in a `0700` directory; restricted to your account on Windows). A subscriber that cannot read the file, such as a dashboard's server, gets it from the `ARCANE_PRESENCE_TOKEN` environment variable instead. No command takes a token as an argument. **Remote access** is only ever a tunnel you put in front of the loopback port, with the token still required. The contract is HTTP plus server-sent events under `/v0/`; its JSON Schema is [`src/assets/schemas/presence.schema.json`](src/assets/schemas/presence.schema.json) (`$id` `https://arcaneai.net/schemas/presence/v0`), shipped as `dist/assets/schemas/presence.schema.json`.

**Registering the MCP server** is yours; Arcane writes no client's configuration. The server accepts a `cwd` argument on both tools, because a client may launch it from any directory.

```bash
claude mcp add --transport stdio --scope user arcane-presence -- spell presence mcp   # Claude Code
codex mcp add arcane-presence -- spell presence mcp                                  # Codex CLI
```

For GitHub Copilot in VS Code, add it to `.vscode/mcp.json` (or your user `mcp.json`):

```json
{ "servers": { "arcane-presence": { "type": "stdio", "command": "spell", "args": ["presence", "mcp"] } } }
```

**Running it as a user service** is optional. Use absolute paths from `which node` and `which spell` (`where` on Windows), because services start without your shell's `PATH`.

<details>
<summary>macOS (launchd), Linux (systemd --user), Windows (Task Scheduler)</summary>

macOS: save as `~/Library/LaunchAgents/net.arcaneai.presence.plist`, then `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/net.arcaneai.presence.plist`.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>net.arcaneai.presence</string>
  <key>ProgramArguments</key>
  <array><string>/absolute/path/to/node</string><string>/absolute/path/to/spell</string><string>presence</string><string>serve</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
```

Linux: save as `~/.config/systemd/user/arcane-presence.service`, then `systemctl --user daemon-reload` and `systemctl --user enable --now arcane-presence.service`.

```ini
[Unit]
Description=Arcane presence service (loopback only)

[Service]
ExecStart=/absolute/path/to/node /absolute/path/to/spell presence serve
Restart=on-failure

[Install]
WantedBy=default.target
```

Windows: a task that starts at logon. If Windows answers "Access is denied", create the same task from an elevated prompt or in Task Scheduler's window.

```bat
schtasks /create /sc onlogon /tn "Arcane presence" /tr "\"C:\path\to\spell.cmd\" presence serve"
```

</details>

### Profiles

Install everything, or just the slice you want:

| Profile | Contents |
| --- | --- |
| `lite` | Spell library + core git & testing conventions — fast start |
| `methodology` | Spells + the full methodology (no security/infra docs) |
| `governance-only` | All standards docs — no spells or agents |
| `full` | Everything — spells, governance, templates, agent definitions |

```bash
spell init --profile full
spell add agent-policies   # or install any component à la carte
spell add spells-build compliance-standards   # or several, in order
```

`spell add` takes one or more names. It checks each component's files before writing any of them: if one already exists, it prints one line naming the file and `--force`, exits 1, and writes nothing from that component. With several names it stops at the first failure and says which were added and which were not attempted; a name that is already installed is skipped. A component that keeps your own file (`.gitattributes`, for example) leaves an existing one alone, with or without `--force`, and creates a missing one. `--dry-run` lists each file as identical, differing or missing, or as one that would be kept or refused, and writes nothing.

### `spell init` in a repository that already has files

`spell init` compares every file of the profile with what is there before it writes. A file identical to the packaged one is adopted. A file that differs, a symlink where a file goes, or a file or directory in the wrong place refuses the whole install: it names each one, exits 1 and installs nothing, and `--dry-run` reports the same. `--force` replaces the files that differ and the links, but never your `README.md`, `project.md`, `TODO.md`, `DECISIONS.md`, `ai-context/system-prompt-context.md`, `.gitignore` or `.gitattributes`: an existing one is always kept. If a write fails part-way, `init` undoes what it wrote.

The `git add` line it prints at the end names what that run wrote or updated, without the files Git ignores and those inside a submodule or nested clone. It names a directory, or its `spell-*` files, only when nothing of yours is in there.

### Agent files you already have

`spell agents init` and `spell agents sync` write `.github/agents/<name>.agent.md` and record what they wrote under `agentFiles` in `.arcane.json`. A file Arcane did not write, or one you have edited since, is left as it is and named. To take Arcane's version of it, move or delete it and run `spell agents sync`; to change a persona and keep it regenerating, edit its definition in `.arcane/agents/`.

Where there is no record, because the install predates it or the repository has no `.arcane.json`, a file is regenerated only if it is exactly the one Arcane ships for that persona. A persona you had already customized is kept and named when its definition changes again: delete the file and run `spell agents sync` to regenerate it.

`spell uninstall` deletes an agent file only when it still matches that record, or is identical to what Arcane would write now. It names everything else in `.github/agents`, keeps it, and removes the directory only if that leaves it empty; `--dry-run` lists both. On an install with no record, a file rendered from an earlier definition or version is therefore kept: delete it yourself.

The OpenClaw workspace files (`IDENTITY.md`, `SOUL.md` and `TOOLS.md` under `~/.openclaw`) are protected the same way. They are outside Git and shared by all your repositories, so their record is `~/.openclaw/.arcane-agent-files.json`, and a file still exactly as Arcane renders it, under one of Arcane's names, is updated with or without it. A workspace where a persona file is not Arcane's and none is still as Arcane wrote it gets none of the three: this includes the starter files OpenClaw creates in its main workspace. Move or delete them and run `spell agents sync`. `spell agents sync --no-openclaw` skips the workspaces.

### What `spell uninstall` removes

`spell uninstall` deletes what Arcane wrote and you have not changed, then `.arcane.json`. It names everything it keeps, and `--dry-run` lists both without deleting anything.

| File | Deleted when |
| --- | --- |
| A file `.arcane.json` lists | it still matches the hash recorded for it |
| `README.md`, `project.md`, `TODO.md`, `DECISIONS.md`, `ai-context/system-prompt-context.md`, `journal/.gitkeep`, `.gitignore`, `.gitattributes` | the same, and never without a recorded hash |
| `.github/agents/*.agent.md` | it matches its record, or is what the roster renders now |
| `.arcane/agents/*.yaml` | it is identical to the packaged definition |
| `.arcane/agents.yaml` | never: it holds your agent names and roles |
| `.arcane/generated/openclaw-roster.json` | always: every `spell agents sync` rewrites it |
| `.arcane/hooks/pre-commit` | it is the hook Arcane wrote |

A link is kept. On an install made before Arcane recorded hashes, one of Arcane's own listed files is deleted only when it is identical to the packaged one, so files from an earlier version stay behind. The Arcane section is still removed from `CLAUDE.md`, `AGENTS.md` and `.github/copilot-instructions.md`, edits inside its markers included. To reinstall over a standard you edited, move it aside first, or pass `spell init --force`, which replaces it.

The OpenClaw workspace files and their record under `~/.openclaw` are left in place, since your other repositories share them.

### What `spell update` installs

Beyond refreshing what you have, `spell update` installs two things, and reports each by name ([ARC-052](DECISIONS.md#arc-052--spell-update-installs-the-requires-prerequisites-of-installed-components)):

- **Missing prerequisites.** A component that cites another one in `requires` (`spells-build` cites the standards documents) gets it installed when it is missing. It is tracked with hashes like any other component. If a file at its destination already exists, or it is an `initOnly` component, `update` leaves it alone and keeps it in the list with the reason.
- **Newly available components, only when you ask.** In a terminal, `spell update` offers them as a checklist with nothing ticked. Without one, pass `spell update --add-new`. With neither, nothing is installed and the list prints as before. `--add-new` is for repositories, not the user tier.

`spell update` never installs an `initOnly` component (`line-ending-baseline`, `docs-baseline`): adding one changes how Git treats files you already have, so it stays a `spell add` you run yourself. `--dry-run` names exactly the components a real run would install. `spell doctor` installs nothing; it names the command.

### Setup questions, answered by flags

`spell init` asks a few questions about the repository and records the answers in `.arcane.json`; `spell update` asks any that an older install predates. Each question has a flag, on both commands, so a script or an agent harness can answer without a terminal:

| Flag | Answers |
| --- | --- |
| `--role <hub\|consumer>` | Does this repository manage other ventures as a hub? |
| `--tracking-mode <internal\|external>` | Is work tracked in this repository, or in an external tracker? |
| `--external-provider <ado\|github\|jira\|other>` | Which tracker. Only with `--tracking-mode external`, which requires it. |
| `--content-sensitivity <standard\|sensitive>` | May agents quote this repository's contents? |
| `--push-policy <open\|guarded\|blocked>` | May this repository push to a remote? See [Push safety](#push-safety). |
| `--subject-root <path>` | Which directory holds the subject's documents (docs profile). |

```bash
spell init --profile lite --tracking-mode internal --push-policy guarded
spell update --role consumer --content-sensitivity standard
```

A flag answers its question with no prompt, even under `--profile`; a question without a flag is asked on a terminal and skipped without one. A run that skips questions prints the exact `spell update` line that answers them. Values are checked by the same validator as `.arcane.json`, and a bad one exits 1.

A flag only ever answers a question that has no recorded answer yet. To change a recorded answer, edit `.arcane.json` deliberately; the flag is refused and names the current value. The one exception is `--push-policy`, which may also **tighten** a recorded policy (`open` → `guarded` → `blocked`). It can never loosen one.

### Push safety

A repository whose history must never reach a remote records `push_policy: "blocked"`, and gets two controls: a pre-push hook, and a disabled push URL on every remote. `guarded` installs nothing; `spell doctor` reports it, and the spells that push state it and ask first.

```bash
spell block-push     # enforce "blocked" on an initialized repository
spell unblock-push   # lift it: interactive terminal only, and you type the repository name
```

- **`spell block-push`** installs exactly what `spell init` installs for `blocked`, with the same refusals. It never takes over a `core.hooksPath` that another hook manager owns, and it refuses when a push URL is configured outside the repository. It records `blocked` only once both controls are in force, so a refusal changes nothing. Running it again on an enforced repository reports that and changes nothing. It needs no terminal, because it can only tighten.
- **`spell update` never installs push controls.** When it records `blocked`, from a question or from `--push-policy`, it tells you the policy is not enforced yet and to run `spell block-push` ([ARC-049](DECISIONS.md#arc-049--enforcing-a-recorded-push-policy-after-init)).
- **Loosening is only possible through `spell unblock-push`, from an interactive terminal.** No flag, script or other command can move a repository from `blocked` or `guarded` toward `open`: `spell update --push-policy open` on a blocked repository exits 1 and points you at `spell unblock-push`.

These controls stop an accidental push, not a determined operator ([ARC-034](DECISIONS.md#arc-034--push-safety-for-sensitive-repositories)).

### Once per machine

Working across many Arcane repositories at once? Install the spells a single time at the **user tier**, instead of (or as well as) per repository:

```bash
spell init --user       # ~/.arcane/spells/<id>.md, plus one Codex/Copilot skill and one Claude Code command per spell in your home directory
spell status --user     # what the tier holds, and whether any client file is missing or customized
spell update --user     # after upgrading the CLI
spell uninstall --user  # removes what it wrote and you have not changed; names what it keeps
```

Codex, VS Code Copilot and Claude Code each discover the user tier from their own home-directory locations (`~/.agents/skills` and `~/.claude/commands`), so no VS Code setting is needed. Governance stays per repository — only spell delivery moves up a level.

**Agents move the same way.** Your agent roster can live once per machine too:

```bash
spell agents init --user   # ~/.arcane/agents.yaml plus one definition file per role
spell agents sync --user   # renders ~/.claude/agents/<name>.md — read by VS Code and Claude Code
spell agents list --user   # the roster the tier holds
```

Unlike spells, agent files are never delivered by `spell init` or `spell update`: they are rendered from your roster, whose naming strategy decides each file's name and contents, so an upgrade leaves them alone by design (ARC-047). And unlike skills, VS Code does **not** collapse two agents that share a name — a repository carrying its own `.github/agents` files adds a second entry beside the tier's rather than replacing it, so opting the repository out is what produces one set.

`~/.claude/agents` is read by VS Code **and** by Claude Code, so one file gives you the persona in both. Each description ends by saying the persona is for when you ask for it by name: Claude Code reads that field to decide whether to route work to a subagent unprompted, and twelve personas installed once per machine would otherwise start answering in projects that have nothing to do with Arcane. Change that sentence in `renderUserTierAgent` if you want the opposite.

A repository that opts in and has no roster of its own now takes the machine-wide one for its roster tables, rather than refusing.

**Then let a repository stop carrying its own copies.** `spell init` offers this when the machine already has a tier, and an existing repository opts in by setting one field:

```jsonc
// .arcane.json
{ "spell_scope": "user" }   // absent, or "repo", means this repository carries its own spells and agents
```

```bash
spell update          # lists the spell files this repository no longer manages — deletes nothing
spell update --prune  # removes the untouched ones; anything you edited is kept and named
spell agents sync     # stops writing .github/agents here; names the leftovers and the git rm line
spell doctor          # fails loudly if the user tier it now depends on is missing
```

This is what removes the duplication: with the repository's own copies gone, one workspace holding ten Arcane projects shows one set of `/spell-*` entries, not ten. It is also what makes the answer predictable — while both tiers own a command name, which copy a client runs is not something you can read off the docs.

**Tired of answering that question in every new repository?** Tell the machine once:

```bash
spell update --user --default-scope user   # or repo, to go back
```

That pre-selects the answer `spell init` offers in **new** repositories on this machine. It rewrites nothing that already exists, and the question is still asked, so a repository you want to keep self-contained is one keystroke away. An absent `spell_scope` means `repo` permanently, on every machine ([ARC-048](DECISIONS.md#arc-048--an-absent-spell_scope-means-repo-permanently-new-repositories-may-be-pre-selected)) — a preference decides what you are *offered*, never what an existing repository *means*.

If a repository that opted in ever lands on a machine with no tier, `spell update` there now says so, names the store path, and gives you both ways out.

**Shared, team and cloud repositories should stay `repo`.** The field is committed and inherited by every clone, so opting in tells *everyone* who clones that repository to get their spells from a machine-wide install they may not have. Reverse it by setting the field back and running `spell update`, which reinstalls every spell file.

---

## Philosophy

- **Opinionated about *how*, pluggable about *which*.** The framework is strict about the lifecycle, governance, and commit discipline — and adapter-friendly about your tools (tested with Claude Code, GitHub Copilot and Codex; GitHub or Azure DevOps).
- **Markdown is the source of truth.** Everything is plain, reviewable, version-controlled text. No lock-in, no opaque state.
- **Reproducible by design.** Spinning up a new project should mean running `spell init`, not redoing months of process work.

---

## Built in public

The Arcane framework is built *with itself*. From this repo's first commit forward, development happens in the open — planned, implemented, reviewed, and shipped using its own spells, with each session logged. Want to see how the methodology actually works? Watch the commit history.

---

## Contributing

PRs welcome. See **[CONTRIBUTING.md](./CONTRIBUTING.md)** for dev setup and conventions, and **[SECURITY.md](./SECURITY.md)** to report a vulnerability. By contributing you agree your contributions are licensed under MIT.

```bash
npm ci                 # install dependencies
npm test               # run the test suite
npm run build          # produces dist/index.js + dist/assets/
npm run lint           # lint
npm run typecheck      # type-check src/
npm run typecheck:all  # type-check src/, scripts/, test/ and the root configs
```


---

## License

**MIT** — see [LICENSE](./LICENSE). Copyright © 2026 Code Magician LLC.

> The *Arcane* name, logo, and agent art are brand assets of Code Magician LLC; the source code is MIT-licensed.

<div align="center">
<sub>Built by <a href="https://codemagician.ai">Code Magician</a> · <code>spell</code> your way to shipped.</sub>
</div>

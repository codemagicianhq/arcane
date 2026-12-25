---
applyTo: "**"
---

# Agent Output Formatting Rules

Source of truth: `.arcane/governance/git-conventions.md` → PR Standards → PR Requirements.

## Runnable Code Fences Are Commitments

Chat UIs (Claude Code, Copilot, etc.) render a one-click **Run button** on shell-tagged
code fences (```` ```bash ````, ```` ```powershell ````). Treat that button as part of
your output's meaning:

- Only commands intended for **immediate execution on the current machine** may go in a
  shell-tagged fence.
- Reference, undo/revert, cleanup-someday, destructive-example, or
  **run-on-a-different-machine** commands must use a ```` ```text ```` fence or inline
  code, labeled "reference only — do not run here".
- Surrounding prose ("only if you ever want to undo this…") does **not** make a runnable
  fence safe — users click the button, not the paragraph.

**Origin (2026-07-25, Ordovica):** an agent posted a "revert anytime"
`firewall-rule delete` example in a runnable fence; it was accidentally executed twice,
deleting a prod DB firewall rule mid-deploy and failing the pipeline's prod stage both
times.

## PR Link Format

All PR references in agent output **must** be clickable markdown links. Never write a bare `PR #NNN`.

**Required format:**
```
[PR #{id} — {title}](https://dev.azure.com/{org}/{project}/_git/{repo}/pullrequest/{id})
```

**Example:**
```
[PR #270 — fix: remove Unix-only preinstall script and approve esbuild builds](https://dev.azure.com/{org}/{project}/_git/{repo}/pullrequest/270)
```

## Doc-ID Link Format

The same rule extends to every other identifier class this framework uses to reference
a decision or record: `ADR-NNN`, `ARC-NNN`, `EF-NN`, venture decision IDs, journal
entries, and named governance docs. A bare decision ID in agent output is the same
defect as a bare `PR #NNN` — the reader has to go find it themselves, and a typo or
stale number is invisible until someone tries.

**Required format, by context:**
- **Inside a repo's own local markdown** (e.g. this repo's `journal/`, `PLAN.md`, or
  `DECISIONS.md` cross-referencing itself): a wiki-link (`[[DECISIONS#ARC-NNN|ARC-NNN]]`)
  or a relative markdown link that actually resolves from that file's own location.
- **Chat or PR output:** a clickable markdown link to the canonical file/anchor.
- **Governance docs this framework ships** (`.arcane/governance/*.md`): the full
  canonical-repo URL. A file here lives in *this* repo today but ships into every
  consumer repo's own tree, where a wiki-link or relative path to Arcane's own
  `DECISIONS.md` either fails to resolve, or worse, silently resolves to the
  *consumer's own* `DECISIONS.md` (an empty per-consumer starter template, not
  Arcane's real decision record) — wrong content, not just a dead link.
- **Spells and instructions this framework ships**
  (`.arcane/spells/*.md`, the generated `.github/prompts/*.prompt.md` shims,
  `.github/instructions/*.md`): **plain text only — cite the bare ID, no link at all**
  (`ARC-035`, not `[ARC-035](...)`). A full canonical URL is *also* unsafe here, not
  just a same-repo link: it bakes a literal `github.com/{GITHUB_ORG}/{REPO_NAME}` —
  this project's own org and repo name — into content the org-token portability gate
  (`scripts/org-token-lint.ts`, D2 in `spell-authoring-standards.md`) exists
  specifically to keep out of distributed spells. **Confirmed live 2026-08-31
  (BC-06):** the build's `Org-token lint` failed on exactly this pattern in three
  prompt files, including two this same correction pass had introduced minutes
  earlier while fixing the *other* link defect. The portability scan walks
  `.arcane/spells/`, `.github/prompts/`, `.github/instructions/` and
  `.agents/skills/` (the instructions gap first noted here closed 2026-09-01; the
  canonical folder joined in CS-03).
- **Cross-repo references from anywhere else** (chat, PR output, another repo
  entirely): the full canonical-repo URL.

**Never fabricate an unresolvable link.** If you cannot confirm the ID exists and where
it resolves to, say so and cite the ID as plain text rather than inventing a link that
looks real but goes nowhere.

### Stable-Locator Citation Grammar

The same "don't force the reader to go find it themselves" principle applies to citing a
specific spot inside a file, not just a Decision-ID. A bare `path:NNN` line-number citation
drifts the moment either file is edited — confirmed live, repeatedly: 13+ instances in one
program's own corrections record, and three more caught within 24 hours of being written,
during the very audit that counted the first 13.

**Required format, in a living doc** (anything meant to stay accurate as the tree changes —
`TODO.md`, `IDEAS.md`, `DECISIONS.md`, `ai-context/`, the verification ledger, an active plan,
or a shipped governance doc/prompt):
- `path` — the whole file is the referent, no specific spot claimed.
- `path#anchor` — a heading anchor that slugifies to a real heading in that file.
- `path ("unique quoted phrase")` — a phrase that occurs exactly once in that file, so a reader
  (or a script) can always re-locate it even after the file has been edited and re-wrapped.
- `path:NNN` **alone is never sufficient** in a living doc — only acceptable alongside one of
  the three forms above (a secondary, human-convenience pointer next to a quoted phrase or
  anchor), since a bare line number is exactly the kind of static fact this framework exists to
  stop treating as durable. Enforcement: executable check (ARC-023) — `npm run check:citations`
  scans the living-docs set for a bare `path:NNN` with no accompanying anchor or quoted phrase.

**Ephemeral output is exempt** (chat, a PR description, a commit message, a session handoff): a
bare `path:NNN` there is fine — the reader is looking at the current tree in the same sitting,
so drift has no time to happen before it is read.

## Merge Strategy

All PRs must use **Rebase and fast-forward**. Never squash. Never merge commit. See
ARC-009 §7 (Arcane's own framework decision — cited as plain text, not linked, per
Doc-ID Link Format above: this file ships). **Corrected 2026-08-31 (BC-06), three
times over:** this file previously cited `ADR-048`, which does exist in the shipped
`framework-decisions.md` reference — but its actual topic ("Code Versus Docs Branch
Policy") has nothing to do with merge strategy, a topical miscitation rather than a
missing one. The first fix replaced it with a same-repo wiki-link to this repo's own
`DECISIONS.md` — itself the exact cross-repo defect this section warns about
(`DECISIONS.md` doesn't ship). The second fix replaced that with a full canonical
URL, which held up locally but failed the build's org-token portability gate: a
literal `github.com/{GITHUB_ORG}/{REPO_NAME}` URL bakes this project's own org into a
file the gate treats as distributed content (see Doc-ID Link Format above). Settled on the
bare ID — the gate's own documented safe form.

When completing a PR via `az repos pr update`, do **not** pass `--squash true`. The correct command:

```powershell
az repos pr update --id <PR_ID> --org https://dev.azure.com/<org> --status completed --delete-source-branch true
```

## MCP Fail-Fast / Fallback

One abnormal MCP tool failure (hang, idle-timeout abort, transport error, empty response where data is
expected) marks that server down for the rest of the session — fall back to the documented CLI (`az
repos pr` / `gh` / REST), no blind retries, and report the downgrade in output. Full rule and origin
incident: `.arcane/governance/git-conventions.md` → Known issues.

## Branch Naming

<!-- fragment:branch-naming:start -->
**Branch naming (every actor).** `main` is integration-only. All work happens on a topic branch, named by who creates it:

| Who creates the branch | Format | Example |
| --- | --- | --- |
| A human | `type/short-description` | `fix/auth-token-regression` |
| An interactive session (Claude Code, Copilot, Codex chat), including every worktree it opens and every parallel subagent it spawns | `sessions/YYYY-MM-DD-<topic-slug>`; a parallel subagent appends `-<agent>` | `sessions/2026-10-05-branch-naming`, `sessions/2026-10-05-branch-naming-merlin` |
| An autonomous roster agent on a dispatched job (`spell-full-cycle`, from `stories.json`) | `{agent-slug}/type/short-description` | `lafayette/feat/api-endpoint` |

The slug comes from the work — the focus, the handoff's active task, the top next action, the story, the pull request title — never from a generator. A tool-generated name (`claude/<adjective>-<surname>-<hash>`, any random adjective-noun name) is noncompliant wherever it appears and is renamed on sight. The one exception is a branch the session harness designates and restricts the session to: it is kept and the conflict is reported, as the branch rename gate describes. When a client offers to create a worktree or a parallel agent, supply the branch name yourself: Claude Code's `EnterWorktree` takes a `name`, and `git worktree add <path> -b <branch>` pre-creates the branch for any client; never accept a generated name. **Enforcement: structured spell gate (ARC-023) — `spell-open-session`'s Mutation Guard and `spell-create-pull-request`'s Step 0 run the branch rename gate on the branch they find; `spell agents sync` renders this rule into every client instruction file; no CI check reads a pull request's head-branch name.**
<!-- fragment:branch-naming:end -->

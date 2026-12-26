# Architecture: Enforced security review on pull requests

Source: [PRD.md](PRD.md). **Revision 4, 2026-12-26.** It awaits the operator's confirmation and replaces revision 3, which he did not confirm.

How it got here. On 2026-12-25 the operator approved five choices, then asked that Codex and Copilot be supported and that Arcane guide the setup (revision 2, merged in #573), then asked for the best affordable design instead of the smallest change (revision 3, review inside CI, never committed). An independent re-review of revision 3 found it right at the core and short in three places: outside contributors could never pass, "prevents a self-review" was untested, and the private store was most of the setup cost. The operator asked for the plan to be revised and proposed that outside contributors' pull requests be security-reviewed when he approves them. This revision does that.

Approval of the plan never covers a change to repository settings, secrets, required checks or the manifest. Each is listed under [Operator actions](#operator-actions) and waits for its own yes.

Evidence labels: **checked** (read or run in this feature's sessions), **inferred** (follows from what was read, not tested), **told** (a web page read through a fetch, the operator, or another session).

## Overview

A workflow on `main` evaluates every pull request, from any author and any tool. Its deterministic checks need no secret, so they run for forks too. When the evaluator asks for a review, the same run performs it: one job lets the model read the pull request with read-only tools and holds the only secret, the operator's Claude subscription token; a secret-free job turns the model's enumerated verdict into the required check. For a pull request from someone without write access, the model review waits until the operator approves it, which is his proposal built into the gate. Findings on lines a pull request adds are shown on the pull request; everything else stays private. A counts-only record of each review lands in `docs/security/reviews/`.

No agent session, in any tool, writes anything the gate trusts.

## Decisions

### D1: Where the gate runs

- **Options:** (A) a `pull_request_target` workflow on a GitHub-hosted runner. (B) a `workflow_run` workflow that follows an unprivileged `pull_request` run. (C) the shipped templates on a self-hosted runner.
- **Decision:** A, with B as the fallback SR-01 tests.
- **Rationale:** Under `pull_request_target` the workflow file comes from the default branch, so a pull request cannot edit the gate. GitHub's condition for using it safely is that pull request code is inspected as data and never executed, which is how the evaluator works (`docs/plans/security-coverage/PLAN.md:124`, checked). C contradicts GitHub's guidance for public repositories (told), and the organization has no self-hosted runners (told: operator).
- **Known limits:** GitHub blocks `pull_request_target` by default in public repositories since 2026-12-02; it can be re-allowed for one workflow file through an Actions event policy: repository Settings, Policies under Actions, a policy whose "Restrict events" section permits the event for that file (told: GitHub Changelog and docs, stored copies). Whether an organization on GitHub Free can create that policy is unknown and is the first thing SR-01 tests, because everything else depends on it.
- **ADR:** Needs new ADR (ARC-066).

### D2: Who reviews

- **Options:** (A) a separate agent session. (B) the trusted workflow. (C) the operator by hand.
- **Decision:** B for authors with write access, B after the operator's approval for everyone else (D5).
- **Why not A:** tested on 2026-12-25. A session with only the project repository was refused by the store; a second session attached the store to itself with one call and no prompt, and pushed (checked, and told: `sr-01b-reviewer-access-test.md`). Separation between sessions is a convention.
- **Cost:** a token from `claude setup-token` lets the action run on a Pro, Max, Team or Enterprise subscription instead of API billing (told: code.claude.com/docs/en/github-actions). Standard hosted runners are free for public repositories (told: GitHub billing docs). Reviews draw on the operator's plan limits, which the documentation does not state. The documentation advises against that token for a secret shared across an organization, because it is tied to one person; here there is one operator and one environment.
- **ADR:** Needs new ADR (ARC-067).

### D3: Jobs and secrets

- **Decision:** one workflow, three jobs, one secret.

  | Job | Reads pull request text | Secret | Token permissions | Output |
  | --- | --- | --- | --- | --- |
  | `evaluate` | as Git objects, by the pinned CLI only | none | contents: read, actions: read | binding, scope, blockers; evidence in a runner temp directory |
  | `review` (only when the sole blocker is `review-required`) | by the model, with file-read and search tools only | model token | contents: read, security-events: write | verdict, scope, four counts |
  | `gate` | as Git objects, by the pinned CLI only | none | contents: read, pull-requests: write | the required check; one counts-only comment |

- **`evaluate` and `gate` need nothing private.** The feed comes from the feed workflow's latest successful run on `main` (D8). Evidence and the review record live in the runner's temp directory for the length of the run. The check on the commit and the ledger comment are the durable record.
- **`review`:** the workspace holds `main`, which supplies the prompt, the schema and the CLI. The pull request is fetched into a separate data directory, as the action's guidance for this event requires (told). No shell, network or write tool. The answer must match a JSON schema. A CLI step validates it, sends the findings to the report sink (D6) and passes on only `verdict`, `scope` and four counts, each matched against a strict pattern. Nothing of the answer is printed.
- **`gate`:** runs `spell security review record` with those values into the temp review directory, then the evaluator again. It never sees free text from the model.
- **The model token's environment** is limited to the default branch. A deployment branch rule is matched against the run's ref (told: GitHub docs), so a pull request that edits the workflow, which runs under `pull_request` with a pull request ref, gets no secret. That this event's run carries the base branch ref is for SR-01 to confirm.
- **Model call:** `claude-code-action` with `CLAUDE_CODE_OAUTH_TOKEN`, a `--json-schema` argument and its `structured_output` output (told). It refuses bot actors unless `allowed_bots` names them, and users without write access unless `allowed_non_write_users` does (told), so both are set deliberately. If the action cannot be confined to read-only tools, the fallback is the Claude Code CLI run headless.
- **When the plan's limit is reached:** the model call fails, the check stays red, nothing is recorded. Re-running the failed job is the recovery.
- **ADR:** Covered by ARC-067.

### D4: What is prevented, and what is only claimed

- **Stated precisely:** no agent session can write a review record, because no record exists outside a workflow run on `main` and no session holds a credential the gate reads.
- **Not yet earned, to be tested in SR-01 before anything is built on it:**
  1. *A look-alike check.* A pull request could add a workflow whose job reuses the required check's name. If GitHub accepts that for the ruleset, the gate's result is reported instead by a small dedicated GitHub App and the ruleset's required check is pinned to that app as its source (told: the independent re-review says a ruleset can name the expected source; I have not read that page). An app is free and adds one secret in one small job.
  2. *Sessions acting as the operator.* Reading the ruleset works from a session (checked). Whether a session can change a ruleset or an environment has not been tried. The test is a write that changes nothing, and it needs the operator's explicit approval first.
- **Not prevented, by design:** a pull request can try to talk the model into a false `pass`. The model has no tools to reach beyond reading, secrets, blocking advisories and coverage gaps are decided by the evaluator and no verdict overrides them, and the operator's merge is the last check. A repository administrator can change the rules.
- **ADR:** Covered by ARC-067, in these words.

### D5: Outside contributors

- **Options:** (A) forks cannot pass (revision 3). (B) no gate for outside contributors; the operator reviews by hand when approving (the operator's proposal). (C) deterministic checks for everyone; the model review for an outside contributor runs when the operator approves it.
- **Decision:** C. It is B with the tooling attached.
- **How:** `evaluate` and `gate` are secret-free, so they run for every pull request. For an author without write access the `review` job uses a second environment that names the operator as required reviewer. He opens the run and approves; the review then runs on his subscription, against that head commit. Until he does, the check waits. He can also decline to run it and use the override (D7). Required reviewers on environments are available on public repositories on every plan (told: GitHub docs).
- **Why not plain B:** it would make the required check meaningless for exactly the pull requests written by strangers, and leave the operator reviewing without the gate's help. Under C his approval is still the trigger, and nothing is asked of the contributor.
- **Collaborators with write access** need no setup. Their pull requests are reviewed automatically.
- **Built after the 31-fix test.** Until then a fork's pull request gets the deterministic result and a clear message that the review needs the maintainer.
- **Unknown:** how Dependabot's pull requests are treated under this event, including which secrets they receive. SR-01 includes one.
- **ADR:** Covered by ARC-067.

### D6: Where findings go

- **Options:** (A) a private store repository, with the report encrypted between jobs. (B) GitHub code scanning, by uploading the findings as SARIF from the `review` job. (C) counts only.
- **Decision:** B if SR-01's spike passes, A as the fallback. C is always on.
- **Rationale:** With code scanning, alerts are visible to people with write access, and annotations appear on the lines a pull request changes (from my general knowledge of the product and the re-review's suggestion; no page was read for this, so treat it as unverified). That gives the author the feedback loop without a store, a deploy key, a second environment or encryption, and it answers the earlier question of how an author learns what to fix: findings on lines the pull request adds are shown there, findings about existing code stay in the alerts. Lines a pull request adds are already public and unmerged.
- **This relaxes a rule.** The first plan said no finding text on GitHub. Under this decision, findings about a pull request's own added lines are visible on it. Findings about existing code are not.
- **Not verified:** upload from this event type, how alerts attach to a pull request ref, and that the model's file and line references are precise enough to annotate. Code scanning is free for public repositories and needs a paid add-on for private ones (inferred, not read).
- **The store repository** `codemagicianhq/arcane-security-store` already exists. If the spike passes it is not needed and can be deleted by the operator. If it fails, the store returns as the report archive with a deploy key, a sealing key pair and the Claude GitHub App removed from it, as in revision 3.
- **ADR:** Covered by ARC-067.

### D7: A recorded override for a wrong fail

- **Decision:** the ruleset has no bypass list (checked), so a wrong `fail` would otherwise end with the check being switched off. A label `security-override:false-positive` or `security-override:accepted-risk` on the pull request makes the run add an approval job in an environment that names the operator as required reviewer. After he approves, `gate` records `verdict: overridden` with that reason for that binding. Only the model's verdict can be overridden. A secret, a blocking advisory or a coverage gap cannot.
- **Why an environment approval and not a comment:** sessions act on GitHub as the operator and could post a comment or add a label. Whether a session can approve a deployment is part of D4's second test.
- **ADR:** Covered by ARC-067.

### D8: The advisory feed

- **Decision:** a scheduled workflow on `main` collects the feed in two independent jobs, compares them with a new `spell security refresh-feed agree`, and publishes the agreed feed as an artifact of that run. `evaluate` takes the artifact only from the latest successful run of that workflow file on `main`, checks it against the digest that run printed, and refuses one older than 24 hours. The catalog of package names is a file on `main`; a change to it takes effect only after it merges, and its path joins the evaluator's full-review paths.
- **Rationale:** the feed is public data. It needs integrity, not secrecy. A pull request cannot produce a run of that workflow on `main`.
- **What agreement proves:** that one job's output was not altered and that a transient response did not skew it. Not that the collector is correct or that npm and GitHub served true data.
- **Unproven:** selecting an artifact by workflow, branch and event from another workflow, and whether the built-in token may run the collector's GraphQL query. Both in SR-01.
- **ADR:** Needs new ADR (ARC-069), amending the approval rule at `PLAN.md:74`.

### D9: The public ledger

- **Decision:** `gate` posts one comment per run carrying a counts-only record. `spell security ledger sync`, run by any session with no credential, accepts only comments from the Actions bot that pass the schema and writes them to `docs/security/reviews/<year>/pr-<number>-<binding8>.json` in a record-only pull request, with a generated index. The evaluator gives scope `none` to a change consisting only of valid added records and the index.
- **Schema, no free text:** `pr`, `base`, `head`, `binding`, `scope`, `verdict` (`pass|fail|incomplete|overridden`), `override_reason` (`false-positive|accepted-risk|null`), `counts`, `reviewed_at`, `reviewer_tool`, `reviewer_place` (`ci`), `reviewer_ref` (the run id), `author_access` (`write|outside`), `model_source`, `renewed_from`, `carried_from`.
- **ADR:** Needs new ADR (ARC-068).

### D10: Arcane's threat model

- **Decision:** `threatModel()` resolves the self-hosted manifest the way `declaration()` does (`src/modules/security-readiness.ts:52-65`, checked), and `src/assets/.arcane.json` declares `security.threat_model: ".arcane/governance/threat-model.md"`. Without it every Arcane pull request is reviewed against the generic fallback. The manifest line is an operator-approved change.
- **ADR:** Extends ARC-065.

### D11: Guided setup, verification and a support matrix

- **Decision:** `spell-security-setup` gives one step at a time and runs `spell security setup verify` after each. Verify prints each requirement as `met`, `not met` or `cannot check from here`, and prints the support matrix row that applies. Arcane never changes a setting or a secret itself, and never asks for a secret value in a chat.
- **Support matrix, to be corrected by SR-01's results:**

  | Repository | GitHub plan | Enforced? | Reviewing provider |
  | --- | --- | --- | --- |
  | Public | any | Yes, with a ruleset and an environment | Claude on a subscription, no API bill (told). Codex needs an API key, billed (told). Copilot as reviewer is not built. |
  | Private | Pro, Team, Enterprise | Yes (inferred from the plan pages read) | Same; findings need the store sink unless code scanning is licensed |
  | Private | Free | No. The review can run; nothing can require it | Same |

- **Setup for an adopter under this revision:** allow the event for one workflow file, create one environment with the model token, add two workflow files, declare the check, add the required check. Five steps, against about ten in revision 3.
- **ADR:** Covered by ARC-066.

### D12: Tool neutrality, stated honestly

- **Authoring:** met. The gate reviews a pull request whatever wrote it.
- **Reviewing:** a known gap. Only Claude reviews without an API bill. Codex is a template variant that costs money. Copilot is not built. A project with only a Copilot or Codex subscription can run a session review, which is advisory and proves nothing about independence.
- **ADR:** Covered by ARC-067.

### D13: Deferred

- Carrying a focused review across a rebase that moved only the target: decided after the 31-fix run shows what repeated reviews cost.

## Component Diagram

```mermaid
flowchart LR
    Author[Author: any tool or person] -->|pushes| PR[Pull request commits]
    subgraph Main [Workflows on main]
        Ev[evaluate<br/>no secret]
        Rev[review<br/>model token only<br/>read-only tools]
        G[gate<br/>no secret<br/>required check]
        Feed[feed: two collections + agree]
        Ap{{operator approval<br/>outside authors, overrides}}
    end
    PR -->|Git objects| Ev
    Feed -->|artifact from a run on main| Ev
    Ev -->|review-required| Ap
    Ap --> Rev
    Ev -->|write access: straight through| Rev
    PR -->|files, read only| Rev
    Rev -->|verdict, scope, counts| G
    Rev -->|findings as SARIF| CS[(Code scanning<br/>private alerts,<br/>annotations on added lines)]
    G -->|counts-only comment| PR
    PR -.->|ledger sync, no credential| Ledger[docs/security/reviews]
```

## Data Flow

```mermaid
sequenceDiagram
    participant A as Author
    participant E as evaluate
    participant O as Operator
    participant R as review
    participant G as gate
    A->>E: open or update pull request
    E->>E: deterministic checks, no secret
    alt author has write access
        E-->>R: binding, scope
    else outside contributor
        E-->>O: review waits for approval
        O-->>R: approve this head commit
    end
    R->>R: model reads the pull request, read-only
    R-->>G: verdict, scope, counts
    R-->>A: findings on added lines
    G->>G: record in temp directory, evaluate again
    G-->>A: required check, counts-only comment
    O->>G: merge
```

## Testing Strategy

- Vitest, per `.arcane/governance/testing-standards.md`: 80% for new code, 95% for the record command, the verdict check, the ledger validator and the record-only rule.
- Unit: verdict check against hostile strings in every text field; record refusals; schema acceptance and rejection; feed agreement and disagreement; the record-only rule; threat-model resolution.
- Template tests: no secret in `evaluate` or `gate`; the model token referenced only in `review`; no step resolves into the pull request data directory; no model output echoed; the outside-author path uses the approval environment; the CLI version pinned.
- SR-01 is a real test of GitHub's behaviour, not a design review, and its results replace every "told" and "inferred" above.
- Live negative tests (SR-15), then the 31-fix run (SR-16).

## Security Considerations

- The model reads untrusted text with read-only tools and one secret it has no tool to exfiltrate. Its influence on the gate is six enumerated values.
- The `review` job holds `security-events: write` to upload findings. Without a shell or network tool the model cannot use it.
- The public repository's logs, summaries and artifacts are readable by anyone. A template test asserts nothing of the model's answer is printed or uploaded as an artifact.
- Prevention claims are limited to what D4 states. The two open tests are named there.
- Per `.arcane/governance/threat-model.md`, this adds one privileged actor (the gate workflow on `main`) and one external dependency (the model provider). The threat model is updated in SR-13.

## Implementation Notes

- New modules: `src/modules/security-ledger.ts`, `security-review.ts`, `security-setup.ts`; additions to `security-refresh.ts`, `security-template.ts` and `security-readiness.ts`; commands registered in `src/index.ts`.
- No new runtime dependency.
- Every story touching `src/assets/` runs `spell-bump` and `npm run check:self-host-parity`.
- Existing templates stay; `github-pr-hosted` and `github-feed` are added.
- In the cloud container: `npm ci --ignore-scripts` before running the CLI from source.

## Operator actions

Nothing below has been done.

**Now**

- Confirm revision 4.

**For SR-01, one at a time as the spike asks**

- Allow `pull_request_target` for the spike's throwaway workflow file in the Actions event policy, and approve that file being added and removed.
- Run `claude setup-token` on his own machine and save the token in a new Actions environment limited to `main`. He enters it himself.
- Approve the write-that-changes-nothing test of whether a session can alter a ruleset or environment.

**Before the gate goes live (SR-14)**

- Approve adding the two workflows, and allow the event for the gate's file.
- Approve the `security.threat_model` line in `src/assets/.arcane.json`.
- If SR-01 shows a look-alike check works: create the small GitHub App and add its key.
- If the code scanning spike fails: set up the store as the report archive.

**After the 31-fix test (SR-16)**

- Add the gate as a required check in the `protect main` ruleset.
- Create the approval environment for outside contributors and overrides.

**Housekeeping, whenever convenient**

- The store's test branch `sessions/2026-12-25-reviewer-access-test` can be deleted. If the code scanning spike passes, the store repository itself is no longer needed.

Already answered: the organization is on GitHub Free and has no self-hosted runners.

Related: [[features/security-review-enforcement/PRD]], [[docs/plans/security-coverage/PLAN]], [[.arcane/governance/threat-model]], [[DECISIONS]].

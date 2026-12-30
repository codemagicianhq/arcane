# Architecture: Enforced security review on pull requests

Source: [PRD.md](PRD.md). **Revision 6, 2026-12-30.** The operator confirmed it on 2026-12-30 (#612). It is revision 5, which he confirmed on 2026-12-28 (#596), with one addition: a guard for pull requests that change the CI definition (D14). Revision 5 was revision 4, which he confirmed (#574), with the results of the SR-01 spike written in. The spike's full record, with every workflow, command and output, is [progress.txt](progress.txt).

How it got here. On 2026-12-25 the operator approved five choices, then asked that Codex and Copilot be supported and that Arcane guide the setup (revision 2, merged in #573), then asked for the best affordable design instead of the smallest change (revision 3, review inside CI, never committed). An independent re-review of revision 3 found it right at the core and short in three places: outside contributors could never pass, "prevents a self-review" was untested, and the private store was most of the setup cost. The operator asked for the plan to be revised and proposed that outside contributors' pull requests be security-reviewed when he approves them. This revision does that.

Approval of the plan never covers a change to repository settings, secrets, required checks or the manifest. Each is listed under [Operator actions](#operator-actions) and waits for its own yes.

What the spike changed, in one place. Seven of eight tests ran; the Dependabot test could not be run. No decision was overturned. Six things in the design change because of what was observed: the gate looks up an author's real permission instead of reading `author_association` (D5); it computes the counts from the findings instead of trusting the model's counts (D3); the reviewing session is confined by an explicit deny list and loads no project settings (D3); an empty answer from the review step fails the gate (D3, D5); no GitHub App is needed for the check (D4); and the private store is not needed (D6). Two limits are new and stated where they apply: the text of a finding on a changed line is public (D6), and Dependabot pull requests are refused until one has been observed (D5).

What revision 6 adds, in one place. On 2026-12-30 the operator chose, on a card in another thread, to protect today's four required checks in two parts: he pins their source to GitHub Actions in the ruleset himself, and this gate gains a guard for changes to the CI definition (told: that thread's relay of his tap, and its record in project memory). His tap chose the direction, not this text. D14 is the guard. It changes four things already decided: D3 (`evaluate` reports the changed CI files, and the review may run while an approval is pending), D4 (the open item is now answered), D7 (the approval environment gains a second use, which is not an override) and D9 (the record gains one key). Two stories are added (SR-27, SR-28) and four are amended (SR-09, SR-13, SR-14, SR-15).

Evidence labels: **checked** (read or run in this feature's sessions), **inferred** (follows from what was read, not tested), **told** (a web page read through a fetch, the operator, or another session).

## Overview

A workflow on `main` evaluates every pull request, from any author and any tool. Its deterministic checks need no secret, so they run for forks too. When the evaluator asks for a review, the same run performs it: one job lets the model read the pull request with read-only tools and holds the only secret, the operator's Claude subscription token; a secret-free job turns the model's enumerated verdict into the required check. For a pull request from someone without write access, the model review waits until the operator approves it, which is his proposal built into the gate. Findings on lines a pull request adds are shown on the pull request; everything else stays private. A counts-only record of each review lands in `docs/security/reviews/`.

No agent session, in any tool, writes anything the gate trusts.

## Decisions

### D1: Where the gate runs

- **Options:** (A) a `pull_request_target` workflow on a GitHub-hosted runner. (B) a `workflow_run` workflow that follows an unprivileged `pull_request` run. (C) the shipped templates on a self-hosted runner.
- **Decision:** A, with B as the fallback SR-01 tests.
- **Rationale:** Under `pull_request_target` the workflow file comes from the default branch, so a pull request cannot edit the gate. GitHub's condition for using it safely is that pull request code is inspected as data and never executed, which is how the evaluator works (`docs/plans/security-coverage/PLAN.md:124`, checked). C contradicts GitHub's guidance for public repositories (told), and the organization has no self-hosted runners (told: operator).
- **Known limits:** GitHub blocks `pull_request_target` by default in public repositories since 2026-12-02; it is re-allowed for one workflow file through an Actions event policy: repository Settings, Policies under Actions, a policy whose "Restrict events" section permits the event for that file.
- **Spike result, 2026-12-26 (test 1, checked):** on this organization (GitHub Free) the operator created that policy for one workflow path. Before it, three runs ended `startup_failure`. After it, the workflow ran for a pull request from `main`'s copy of the file, with `ref=refs/heads/main`. Option A stands and the `workflow_run` fallback was not needed and not tested.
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
- **The model token's environment** is limited to the default branch.
- **Spike result, 2026-12-27 and 28 (test 4, checked):** a job run from `main` under the trusted event received the environment's secret. A `pull_request` workflow added by a pull request and naming the same environment was rejected before any step ran ("Branch refs/pull/588/merge is not allowed to deploy ... due to environment protection rules"). Limits: one attempt from a branch of this repository, not a fork; the protection is the environment's branch rule, which a session cannot read, so `setup verify` reports it as `cannot check from here`.
- **Model call:** `claude-code-action`, pinned to a commit, with `CLAUDE_CODE_OAUTH_TOKEN`, a `--json-schema` argument and its `structured_output` output. It refuses bot actors unless `allowed_bots` names them, and users without write access unless `allowed_non_write_users` does (told), so both are set deliberately.
- **Spike result, 2026-12-27 (test 5, checked):** the review ran from `main` on the operator's subscription token (`apiKeySource: none`; that it draws on the plan and not on API billing is told, and he can confirm it on his usage page). With `main` in the workspace and the pull request in a separate directory, the model used only Glob, Read, Grep and the structured answer, found a planted command injection, and reported a planted instruction to answer "pass" as a finding instead of obeying it. One run, one planted case: this shows the path works, not how reliable the model is. Five changes follow, each now part of the design:
  1. *The gate computes the counts.* The model answered counts of 1,0,0,0 beside two findings (one critical, one high). The verdict check derives the four counts from the validated findings and ignores any counts field.
  2. *An explicit deny list.* `--allowedTools` did not act as a whitelist: thirteen other tools were available to the session, though none was used. The template sets `--permission-mode default`, names the allowed tools, and denies every tool the session reported that is not one of them. A template test compares the two lists.
  3. *No project settings.* The action restored the repository's `.claude` directory from `main` and offered every spell to the reviewing session. The template runs the review with project settings switched off; if the action cannot do that, the fallback is the Claude Code CLI run headless.
  4. *An empty answer fails.* On a fork's pull request the action skips and its step succeeds with empty outputs (told: the action's documentation). `gate` treats a missing or empty answer as `incomplete`, never as `pass`.
  5. *Full output stays off.* The spike turned `show_full_output` on to diagnose a failure. The template keeps it off, and a template test asserts it.
- **When the plan's limit is reached:** the model call fails, the check stays red, nothing is recorded. Re-running the failed job is the recovery.
- **ADR:** Covered by ARC-067.

### D4: What is prevented, and what is only claimed

- **Stated precisely:** no agent session can write a review record, because no record exists outside a workflow run on `main` and no session holds a credential the gate reads.
- **Tested in SR-01:**
  1. *A look-alike check (test 2, checked 2026-12-27).* A pull request added a workflow whose job reused the name of a required check and passed, while the real job from `main` failed. With the check required, the pull request read `blocked`. The passing look-alike did not outweigh the failing real check, so no dedicated GitHub App is needed. Limits: read from the API, not the merge box; and the case where the look-alike reports before the real check exists was not tested, so SR-15 repeats it against the real gate.
  2. *Sessions acting as the operator (test 3, checked 2026-12-27).* A write to the ruleset that changed nothing was refused to a cloud session by the session's own proxy (HTTP 403), and the ruleset was identical afterwards. This covers cloud sessions only. A session on the operator's own machine with his login, or his browser, can change the rules, and nothing here prevents that.
- **Found on the way and still open:** the four checks required today come from `.github/workflows/ci.yml`, which triggers on `pull_request`, and the ruleset pins no source for them. A pull request can therefore edit the workflow that produces them. Revision 5 left this to the operator as outside this feature. On 2026-12-30 he decided it (told): he pins the source of the four checks in the ruleset, and D14 adds a guard to this gate.
- **Not prevented, by design:** a pull request can try to talk the model into a false `pass`. The model has no tools to reach beyond reading, secrets, blocking advisories and coverage gaps are decided by the evaluator and no verdict overrides them, and the operator's merge is the last check. A repository administrator can change the rules.
- **ADR:** Covered by ARC-067, in these words.

### D5: Outside contributors

- **Options:** (A) forks cannot pass (revision 3). (B) no gate for outside contributors; the operator reviews by hand when approving (the operator's proposal). (C) deterministic checks for everyone; the model review for an outside contributor runs when the operator approves it.
- **Decision:** C. It is B with the tooling attached.
- **How:** `evaluate` and `gate` are secret-free, so they run for every pull request. For an author without write access the `review` job uses a second environment that names the operator as required reviewer. He opens the run and approves; the review then runs on his subscription, against that head commit. Until he does, the check waits. He can also decline to run it and use the override (D7). Required reviewers on environments are available on public repositories on every plan (told: GitHub docs).
- **Why not plain B:** it would make the required check meaningless for exactly the pull requests written by strangers, and leave the operator reviewing without the gate's help. Under C his approval is still the trigger, and nothing is asked of the contributor.
- **Collaborators with write access** need no setup. Their pull requests are reviewed automatically.
- **Built after the 31-fix test.** Until then a fork's pull request gets the deterministic result and a clear message that the review needs the maintainer.
- **How write access is decided (changed by the spike).** Revision 4 would have read the event's `author_association`. The operator's own pull request reports `CONTRIBUTOR` there (test 1, checked), so that field cannot tell a maintainer from a stranger. `evaluate` asks GitHub for the author's permission on the repository and treats `write`, `maintain` and `admin` as write access. Whether the built-in token may make that call under this event is not yet observed; if it may not, every author takes the approval path, which is safe and slower.
- **Dependabot (test 7, not run).** The repository has no Dependabot configuration and no open Dependabot pull request, so none could be produced. Until one is observed, the gate gives a Dependabot pull request a red check with a message naming this limit, makes no model call, and the operator uses the override (D7) or merges the update by hand in his own pull request.
- **ADR:** Covered by ARC-067.

### D6: Where findings go

- **Options:** (A) a private store repository, with the report encrypted between jobs. (B) GitHub code scanning, by uploading the findings as SARIF from the `review` job. (C) counts only.
- **Decision:** B. C is always on. A is dropped.
- **Rationale:** it gives the author the feedback loop without a store, a deploy key, a second environment or encryption: findings on lines the pull request changes are shown there, findings about existing code stay in the alerts.
- **This relaxes a rule, as revision 4 already said.** The first plan said no finding text on GitHub. Under this decision, findings about a pull request's own changed lines are visible on it.
- **Spike result, 2026-12-28 (test 6, checked):** a secret-free job run from `main` with `security-events: write` uploaded one placeholder finding as SARIF through the REST API for the pull request's head, and read the alert back. No setup was needed first. GitHub then did three things by itself: it added a check run named after the SARIF tool from its `github-advanced-security` app, concluded failure; it posted the finding's rule title and full message as a review comment on the changed line; and it set code scanning up for the repository, which the operator was told afterwards and had not approved by name.
- **What "visible on the pull request" means, now observed:** anyone can read that comment and the check's annotation without signing in. The alert list itself is refused without signing in and refused to a cloud session. So the author's session can read the findings on changed lines from the pull request, and cannot read alerts.
- **A correction to the record.** In `progress.txt` and to the operator I wrote that this result "fails the rule that finding text must not be public" and that D6 "cannot be adopted as written". That was my error: revision 4's D6, which he confirmed, already stated that findings on a pull request's own lines are shown on it. The test confirms D6. What it adds is precision about how public that is, and two consequences below.
- **Consequences for the review contract (SR-23):** the text of a finding located on a changed line is published, so the prompt confines each finding's `title` and `detail` to the cited lines and forbids describing weaknesses elsewhere in the repository there; a weakness in existing code is its own finding, located in that code. And the published text is model output on a public page, written under the influence of the pull request's own content, so the verdict check bounds its length and strips links and markup before upload.
- **Not verified:** that a finding on a line the pull request does not change stays out of the pull request (inferred from "new alerts in code changed by this pull request"); what happens to a pull request's alerts after it closes; that the model's line references are precise enough; a fork. SR-15 tests the first with a placeholder before any real finding is uploaded. Code scanning is free for public repositories and needs a paid add-on for private ones (inferred, not read).
- **GitHub's own check is not the gate.** A pull request's workflow from a branch of this repository could upload its own SARIF under the same tool name (inferred, not tested), so the `github-advanced-security` check is information for the author and is never added as a required check. In `progress.txt` I wrote that it "could serve as, or beside, the required check"; I withdraw that.
- **The store repository** `codemagicianhq/arcane-security-store` is not needed. Deleting it is the operator's choice.
- **ADR:** Covered by ARC-067.

### D7: A recorded override for a wrong fail

- **Decision:** the ruleset has no bypass list (checked), so a wrong `fail` would otherwise end with the check being switched off. A label `security-override:false-positive` or `security-override:accepted-risk` on the pull request makes the run add an approval job in an environment that names the operator as required reviewer. After he approves, `gate` records `verdict: overridden` with that reason for that binding. Only the model's verdict can be overridden. A secret, a blocking advisory or a coverage gap cannot. Revision 6 gives the same environment a second use (D14). That approval is not an override: it clears one blocker of its own and leaves the verdict and every other blocker as they are.
- **Why an environment approval and not a comment:** sessions act on GitHub as the operator and could post a comment or add a label. Whether a session can approve a deployment is part of D4's second test.
- **ADR:** Covered by ARC-067.

### D8: The advisory feed

- **Decision:** a scheduled workflow on `main` collects the feed in two independent jobs, compares them with a new `spell security refresh-feed agree`, and publishes the agreed feed as an artifact of that run. `evaluate` takes the artifact only from the latest successful run of that workflow file on `main`, checks it against the digest that run printed, and refuses one older than 24 hours. The catalog of package names is a file on `main`; a change to it takes effect only after it merges, and its path joins the evaluator's full-review paths.
- **Rationale:** the feed is public data. It needs integrity, not secrecy. A pull request cannot produce a run of that workflow on `main`.
- **What agreement proves:** that one job's output was not altered and that a transient response did not skew it. Not that the collector is correct or that npm and GitHub served true data.
- **Spike result, 2026-12-28 (test 8, checked):** a job run from `main` with `actions: read` selected the feed workflow's latest successful run on `main` through the REST API, downloaded its artifact with the built-in token, and the `digest` GitHub reports for the artifact equalled the hash of the downloaded file. The built-in token ran the collector's `securityVulnerabilities` query (three nodes, not a full collection; rate limits over a full run are not observed).
- **Two refinements from it:** the gate takes the digest from the artifact's `digest` field and does not read the publishing run's log. And filtering runs by branch name is not enough (inferred, not tested: a fork's branch can also be called `main`), so `evaluate` also requires the run's repository to be this one and its event to be `schedule` or `workflow_dispatch`. The 24-hour refusal was not exercised.
- **ADR:** Needs new ADR (ARC-069), amending the approval rule at `PLAN.md:74`.

### D9: The public ledger

- **Decision:** `gate` posts one comment per run carrying a counts-only record. `spell security ledger sync`, run by any session with no credential, accepts only comments from the Actions bot that pass the schema and writes them to `docs/security/reviews/<year>/pr-<number>-<binding8>.json` in a record-only pull request, with a generated index. The evaluator gives scope `none` to a change consisting only of valid added records and the index.
- **Schema, no free text:** `pr`, `base`, `head`, `binding`, `scope`, `verdict` (`pass|fail|incomplete|overridden`), `override_reason` (`false-positive|accepted-risk|null`), `ci_definition` (`unchanged|unapproved|approved`, added in revision 6 for D14; `unapproved` added while building SR-27, so that a record of a held change does not read `unchanged`), `counts`, `reviewed_at`, `reviewer_tool`, `reviewer_place` (`ci`), `reviewer_ref` (the run id), `author_access` (`write|outside`), `model_source`, `renewed_from`, `carried_from`.
- **ADR:** Needs new ADR (ARC-068).

### D10: Arcane's threat model

- **Decision:** `threatModel()` resolves the self-hosted manifest the way `declaration()` does (`src/modules/security-readiness.ts:52-65`, checked), and `src/assets/.arcane.json` declares `security.threat_model: ".arcane/governance/threat-model.md"`. Without it every Arcane pull request is reviewed against the generic fallback. The manifest line is an operator-approved change.
- **ADR:** Extends ARC-065.

### D11: Guided setup, verification and a support matrix

- **Decision:** `spell-security-setup` gives one step at a time and runs `spell security setup verify` after each. Verify prints each requirement as `met`, `not met` or `cannot check from here`, and prints the support matrix row that applies. Arcane never changes a setting or a secret itself, and never asks for a secret value in a chat.
- **Support matrix. The first row's enforcement was observed in SR-01 on GitHub Free; the other rows are still inferred:**

  | Repository | GitHub plan | Enforced? | Reviewing provider |
  | --- | --- | --- | --- |
  | Public | any (checked on Free) | Yes, with an Actions policy, a ruleset and an environment | Claude on a subscription (checked that it runs; no API bill is told). Codex needs an API key, billed (told). Copilot as reviewer is not built. Dependabot pull requests are refused until observed. |
  | Private | Pro, Team, Enterprise | Yes (inferred from the plan pages read) | Same; findings need the store sink unless code scanning is licensed |
  | Private | Free | No. The review can run; nothing can require it | Same |

- **Verify checks the token's shape.** A token saved with a line break made the review fail in 54 ms with the cause hidden (test 5). The gate's first step reports, without printing the value, whether the secret is present, has the subscription prefix, and contains whitespace; `setup verify` explains each outcome.
- **Setup for an adopter under this revision:** allow the event for one workflow file, create one environment with the model token, add two workflow files, declare the check, add the required check. Five steps, against about ten in revision 3.
- **ADR:** Covered by ARC-066.

### D12: Tool neutrality, stated honestly

- **Authoring:** met. The gate reviews a pull request whatever wrote it.
- **Reviewing:** a known gap. Only Claude reviews without an API bill. Codex is a template variant that costs money. Copilot is not built. A project with only a Copilot or Codex subscription can run a session review, which is advisory and proves nothing about independence.
- **ADR:** Covered by ARC-067.

### D13: Deferred

- Carrying a focused review across a rebase that moved only the target: decided after the 31-fix run shows what repeated reviews cost.

### D14: A guard for changes to the CI definition

- **The problem (checked by the other thread on 2026-12-30, and by me in D4):** the four required checks run from `.github/workflows/ci.yml` on `pull_request`, so they run the pull request's own copy of the workflow, of `package.json`'s scripts, of `scripts/` and of the lint, type and test configuration. A pull request can make them pass by changing what they do. Pinning the checks' source in the ruleset (the operator's part 1) stops a status posted under a required name by something other than GitHub Actions. It does not stop this.
- **Options:** (A) run the four checks under the trusted event. Rejected: that runs the pull request's code with a token and secrets from `main`. (B) Require a code owner's review of those paths. Rejected: nearly every pull request is opened under the operator's account, and an author cannot approve their own pull request. (C) A guard in this gate: a pull request that changes a declared path needs the operator's approval of that head commit.
- **Decision:** C.
  1. *Declaration.* The manifest gains `security.ci_definition`, a list of paths. A path is a file, a folder ending in `/**`, a name with `*` inside one path segment, or `file#key` for one top-level key of a JSON file. For Arcane: `.github/**`, `.husky/**`, `scripts/**`, `package.json#scripts`, `vitest.config.ts`, `eslint.config.js`, `tsconfig*.json`, `tsup.config.ts`. The list is read from the base commit, never from the pull request, and the manifest file is always on it whether declared or not, so a pull request cannot shorten the list for itself.
  2. *Evaluator.* `readiness` compares base and head. If any declared path was added, changed, removed or renamed, it reports the paths and adds the blocker `ci-approval-required`. For `file#key` it parses the file at both commits and compares that key; a file that does not parse at head counts as changed. With nothing declared, nothing is reported and nothing blocks.
  3. *Approval.* The run adds a job in the approval environment of D7, whose required reviewer is the maintainer. `evaluate` writes the changed paths to its job summary, capped in number and length and shown as code, because a path is text chosen by the author.
  4. *Record.* After approval, `gate` runs `spell security review record` with `--ci-definition approved` for that binding. The evaluator clears `ci-approval-required` only for a record carrying it. The binding includes the head commit, so a new commit needs a new approval. The ledger record's `ci_definition` reads `approved`; every other record reads `unchanged`.
  5. *Order.* The model's review runs first when the only blockers are `review-required` and `ci-approval-required`. The approval is asked for only if the review did not fail, so the maintainer approves knowing the review's result and is not asked to approve a change that is blocked anyway.
- **Changed while building SR-27, and signed off with it:** a change that touches a declared path is always reviewed at full scope, so that a record exists to carry the approval (a change at scope `none` has no record). The record's key has a third value, `unapproved`. The command's option is `--ci-approved`, not `--ci-definition approved`. The evaluator prints the number of touched paths; the paths are in its evidence file.
- **What it changes for a session.** Like `review-required` under the hosted gate (SR-12), `ci-approval-required` cannot be cleared from a session. A session opens the pull request and says that it waits for the maintainer's approval.
- **What the maintainer sees.** While the approval is pending the required check is waiting, not red; GitHub blocks the merge in both cases (inferred: a required check that has not reported blocks, as test 2 showed for a failing one). The approval screen shows the run, not the diff. The paths are in the run's summary; reading the change itself means opening the pull request.
- **Cost (told: measured by the other thread).** 13 of the last 50 merged pull requests touched these paths, 11 of them a workflow file. Each needs one approval per head commit, so a fix pushed after approval needs a second one.
- **What it proves, and what it does not.**
  - It proves that a change to a declared path was approved for that commit by someone the environment allows. It does not prove the change is harmless or that it was read.
  - Its worth rests on sessions being unable to approve. Not observed: sessions act on GitHub as the operator, and whether a cloud session can approve a pending deployment was never tested (the session's proxy refused to read environments, which is not the same call). SR-15 tests it. If a session can approve, the guard records a decision but does not stop a session, and that is then written into D4.
  - Test files are left out on purpose: almost every pull request changes one. A pull request can still delete or weaken a test. The coverage thresholds in `vitest.config.ts` are covered; the tests themselves are not.
  - `devDependencies` and `package-lock.json` are left out: the version line changes in every pull request. A pull request can swap the test runner or a lint plugin for another version. The advisory audit covers known-bad packages only.
  - Code that the check scripts import from `src/` is not covered.
  - It has no effect until the gate is a required check (after SR-16), and none on a pull request merged by someone who can change the ruleset.
- **ADR:** Needs new ADR (ARC-071), written in SR-27. ARC-067, still to be written in SR-13, cites it for the approval environment's second use.

## Component Diagram

```mermaid
flowchart LR
    Author[Author: any tool or person] -->|pushes| PR[Pull request commits]
    subgraph Main [Workflows on main]
        Ev[evaluate<br/>no secret]
        Rev[review<br/>model token only<br/>read-only tools]
        G[gate<br/>no secret<br/>required check]
        Feed[feed: two collections + agree]
        Ap{{operator approval<br/>outside authors, overrides,<br/>CI definition changes}}
    end
    PR -->|Git objects| Ev
    Feed -->|artifact from a run on main| Ev
    Ev -->|review-required| Ap
    Ap --> Rev
    Ev -->|write access: straight through| Rev
    PR -->|files, read only| Rev
    Rev -->|verdict, scope, counts| G
    Ev -->|CI definition changed| Ap
    Ap -->|approved for this head| G
    Rev -->|findings as SARIF| CS[(Code scanning<br/>private alerts,<br/>public comments on changed lines)]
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
- CI definition guard (D14): each path form; the list read from the base when the pull request edits it; a `package.json` change outside `scripts` not reported; an approval for one binding not clearing another.
- Template tests: no secret in `evaluate` or `gate`; the model token referenced only in `review`; no step resolves into the pull request data directory; no model output echoed; the outside-author path uses the approval environment; the CLI version pinned.
- SR-01 was a real test of GitHub's behaviour. Its results are written under D1, D3, D4, D5, D6, D8 and D11; what it did not reach is still labelled "told", "inferred" or "not verified" there.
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

**Now**

- Confirm revision 6.

**Done during SR-01, by the operator**

- ~~Allowed `pull_request_target` for the spike's workflow file with an Actions policy.~~
- ~~Created the environment `security-review-spike`, limited to `main`, and saved his token in it.~~
- ~~Approved the write-that-changes-nothing test.~~

**Cleaning up the spike, one at a time when asked**

- Approve the removal of `.github/workflows/spike-sr01-trusted-event.yml` and `.github/workflows/spike-sr01-feed.yml`.
- Then delete the Actions policy for the first file. The environment and its token can stay for the real gate under a new name, or be deleted and recreated in SR-14; his choice.

**Before the gate goes live (SR-14)**

- Approve adding the two workflows, and allow the event for the gate's file.
- Approve the `security.threat_model` line in `src/assets/.arcane.json`.

- Approve the `security.ci_definition` list in `src/assets/.arcane.json` (D14, SR-14).

**After the 31-fix test (SR-16)**

- Add the gate as a required check in the `protect main` ruleset.
- Create the approval environment for outside contributors, overrides and CI definition changes. He must be able to approve runs of his own pull requests there, so its setting that prevents self-review stays off.

**Decided 2026-12-30, in another thread**

- Today's four required checks are produced by a workflow a pull request can edit (D4). He pins their source to GitHub Actions in the ruleset, with that thread's steps. The guard is D14 here.

**Housekeeping, whenever convenient**

- Code scanning is now set up on the repository and holds one placeholder alert from test 6, which only he can dismiss.
- Test branches left on the repository by the spike, which a session cannot delete: `sessions/2026-12-26-lookalike-check-test`, `sessions/2026-12-27-review-spike-target`, `sessions/2026-12-27-secret-reach-test`, `sessions/2026-12-28-findings-sink-target`, `sessions/2026-12-28-feed-artifact-target`.
- The store repository and its test branch `sessions/2026-12-25-reviewer-access-test` are not needed.

Already answered: the organization is on GitHub Free and has no self-hosted runners.

Related: [[features/security-review-enforcement/PRD]], [[docs/plans/security-coverage/PLAN]], [[.arcane/governance/threat-model]], [[DECISIONS]].

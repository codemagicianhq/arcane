# Architecture: Enforced security review on pull requests

Source: [PRD.md](PRD.md). The operator approved its five choices on 2026-12-25 (decision card): private store repository, feed promoted by two agreeing collections, a separate cloud Claude reviewer session, no new paid service, required for Arcane and opt-in for installed projects. That approval covers the plan. It does not cover any change to repository settings, secrets, required checks or the manifest, each of which is listed under [Operator actions](#operator-actions) and waits for its own yes.

Evidence labels: **checked**, **inferred**, **told**, as in the PRD.

## Overview

A trusted workflow on `main` evaluates every pull request with a pinned, published Arcane CLI, reading the pull request's commits as data. It keeps its evidence in a private store repository. When the evaluator asks for a review, a separate cloud Claude session, running in its own environment with the only write credential for review records, performs `spell-security-review` and records the verdict with a new CLI command. The gate is re-run on the same commits and turns green. A counts-only record of each review lands in `docs/security/reviews/` through record-only pull requests that the evaluator can validate mechanically.

The existing evaluator (`src/modules/security-readiness.ts`) is kept. Four things are added around it: a hosted gate template, a feed agreement step, a record command, and a ledger.

## Decisions

### D1: Where the gate runs

- **Options:** (A) `pull_request_target` workflow in `codemagicianhq/arcane`, on a GitHub-hosted runner. (B) A workflow in the private store repository that clones the public repository and reports a commit status through a GitHub App pinned as the check's source. (C) Today's templates on a self-hosted runner.
- **Decision:** A, with B as the fallback if SR-01 shows A is unavailable.
- **Rationale:** Under `pull_request_target` the workflow file comes from the default branch, so a pull request cannot edit the gate, and the job may hold the store credential. GitHub's condition for using it safely is that pull request code is only inspected as data and never executed, which is exactly how the evaluator works (`PLAN.md:124`, checked). C contradicts GitHub's guidance for public repositories (told) and needs a machine. B needs a GitHub App and a way to start runs from outside the public repository, which is more to build and to operate.
- **Known limits:** GitHub blocks `pull_request_target` by default in public repositories since 2026-12-02 (told: two GitHub Changelog titles; not read against this repository). Using A means the operator re-allows the event for this repository. A pull request could also add a second workflow whose job reuses the required check's name. That weakness exists for the four required checks today. It is closed only by an organization ruleset that requires a named workflow, whose availability on this organization's plan I could not check. Until then it is covered by the evaluator demanding a full review for any workflow change and by the operator merging by hand.
- **ADR:** Needs new ADR (ARC-066).

### D2: The store

- **Options:** one private repository; a private repository for evidence plus a public one for records; a storage bucket.
- **Decision:** one private repository in the organization, proposed name `arcane-security-store`, with this layout:

  | Path | Written by | Content |
  | --- | --- | --- |
  | `catalog.json` | operator | approved public package names |
  | `feed/live.json`, `feed/inbox/` | feed workflow | promoted feed, candidates |
  | `evidence/pr-<binding>.json` | gate | full evaluator evidence |
  | `reviews/review-<binding>.json` | reviewer | the record the gate reads |
  | `reports/<binding>.md` | reviewer | the full `spell-security-review` report |
  | `ledger/pr-<number>-<binding8>.json` | reviewer | public-safe record awaiting sync |

- **Rationale:** Approved by the operator. One repository keeps one credential boundary. History gives an audit trail of who wrote each record.
- **ADR:** Covered by ARC-066.

### D3: Reviewer separation

- **Options:** (A) separation by GitHub identity. (B) separation by credential and cloud environment. (C) reviewer inside CI with an API key.
- **Decision:** B.
- **Rationale:** The operator chose a cloud Claude session. A is not available: cloud sessions act on GitHub as the operator (told, PRD F10). Under B the store is not reachable through the sessions' ordinary GitHub access. Three credentials exist: the gate's (write, held as an Actions environment secret), the reviewer's (write, held only in a dedicated cloud environment named for reviews), and an optional read-only one for author sessions (D6).
- **What this does and does not enforce:** An author session in its normal environment cannot write a review record. A session that deliberately switches itself into the reviewer environment could. That is not prevented. It is detectable: the record names its session, and the store's history shows the write. The ADR must say this in these words.
- **Unproven:** whether a cloud environment can hold a Git credential for a second repository alongside the session's built-in GitHub access. Environment variables and network secrets exist (checked: the environment documentation), but I have not pushed with one. SR-01 proves or refutes it before anything depends on it.
- **ADR:** Needs new ADR (ARC-067).

### D4: Recording a review

- **Options:** the reviewer writes the JSON by hand; a CLI command writes it.
- **Decision:** `spell security review record --pr <n> --binding <b> --scope <focused|full> --verdict <pass|fail|incomplete> --counts <critical,high,medium,low> --report <path>`, run from the reviewer environment with the store checked out outside the Arcane checkout. It refuses unless `evidence/pr-<binding>.json` exists in the store, names the same repository, and lists `review-required`. It writes the review record only for `pass`, and always writes the report and the ledger record.
- **Rationale:** The gate trusts this file. A deterministic writer removes hand-made JSON and stops a hostile pull request from steering free-form reviewer output into the record: the reviewer's only inputs to the command are enumerated values and numbers.
- **ADR:** Covered by ARC-067.

### D5: The public ledger (PRD open question 1)

- **Options:** (A) commit the record to the pull request it describes. (B) a protected branch holding only records. (C) record-only pull requests that the evaluator validates.
- **Decision:** C. Records live at `docs/security/reviews/<year>/pr-<number>-<binding8>.json`, with a generated `docs/security/reviews/README.md` index. `spell security ledger sync`, run by the reviewer session at the end of a review, copies records for merged or closed pull requests from the store into one open ledger pull request. The evaluator gives scope `none` to a change that consists only of added files at that path which pass the schema, plus the regenerated index.
- **Rationale:** A voids the review it records (PRD F8). B keeps the information out of `main`, where the operator asked for it. C terminates: a ledger pull request needs no review, so it creates no further record.
- **Schema (every field enumerated, numeric, a date or a hex digest; no free text):** `pr`, `base`, `head`, `binding`, `scope`, `verdict`, `counts{critical,high,medium,low}`, `reviewed_at`, `reviewer_kind` (`cloud-session`), `reviewer_ref` (a session id matched by pattern), `model_source` (`configured|security|docs|generic`), `renewed_from` and `carried_from` (binding or null).
- **Limit:** modifying or deleting an existing record is an ordinary change and gets a full review.
- **ADR:** Needs new ADR (ARC-068).

### D6: How the author learns what to fix (PRD open question 2)

- **Options:** (A) the reviewer posts findings on the pull request. (B) the operator relays them. (C) author sessions get a read-only store credential.
- **Decision:** C, pending the operator's confirmation. On GitHub the reviewer posts only verdict, counts and binding.
- **Rationale:** A publishes finding text on a public repository. B puts the operator in every loop. A read-only credential cannot forge a record.
- **ADR:** Covered by ARC-067.

### D7: Feed approval

- **Options:** as approved in PRD choice 2.
- **Decision:** a scheduled workflow on `main` runs `spell security refresh-feed prepare` in two separate jobs, then a new `spell security refresh-feed agree` compares the two candidates after normalizing collection times, and emits the approved digest for `promote` only when package membership, version lists and advisories are identical. The catalog stays operator-approved: its digest is a repository variable only he sets.
- **What it proves:** that one job's output was not altered and that a transient upstream response did not skew it. It does not prove the collector is correct or that npm and GitHub served true data. The current rule has the same blind spots, plus a human who cannot check them.
- **Unproven:** whether the workflow's built-in token may read the GraphQL advisory data the collector needs. SR-01 checks it. If not, the operator adds a read-only token.
- **ADR:** Needs new ADR (ARC-069). It amends the approval rule in `PLAN.md:74`.

### D8: Review expiry (PRD open question 3)

- **Options:** keep 24 hours and re-review; drop the expiry; renew.
- **Decision:** keep the evaluator's 24-hour rule unchanged. Add `spell security review record --renew <binding>`, which reissues a record when the gate's current binding is identical and the original report exists.
- **Rationale:** The binding already covers the commits, the findings and the advisories (`security-readiness.ts:276`, checked), so an unchanged binding means nothing reviewed has changed. Renewal keeps a trail and leaves the gate's rule alone.
- **ADR:** Covered by ARC-067. Needs the operator's confirmation, because it softens a rule he accepted.

### D9: Arcane's threat model

- **Decision:** `threatModel()` resolves the self-hosted manifest the way `declaration()` already does (`security-readiness.ts:52-65`, checked), and `src/assets/.arcane.json` declares `security.threat_model: ".arcane/governance/threat-model.md"`.
- **Rationale:** Without it every Arcane pull request is reviewed against the generic fallback (PRD F5).
- **ADR:** Extends ARC-065. The manifest line is an operator-approved change.

### D10: Reviews when only the target moved (PRD S3)

- **Decision:** deferred to its own ADR and the last story. Proposed rule: `--carry-from <binding>` is allowed only when the earlier scope was `focused`, the pull request's own patch is byte-identical, and findings and advisories are unchanged. A `full` review is never carried.
- **ADR:** Needs new ADR (ARC-070). Not built if rejected.

## Component Diagram

```mermaid
flowchart LR
    subgraph Public [Public: codemagicianhq/arcane]
        PR[Pull request commits]
        Gate[Gate workflow on main<br/>pinned CLI, hosted runner]
        Feed[Feed workflow on main<br/>two collections + agree]
        Ledger[docs/security/reviews]
    end
    subgraph Private [Private: store repository]
        Ev[evidence/]
        Rv[reviews/]
        Rp[reports/]
        Fd[feed/]
    end
    subgraph Cloud [Claude cloud]
        Author[Author session<br/>default environment]
        Reviewer[Reviewer session<br/>review environment]
    end
    Author -->|pushes| PR
    PR -->|read as data| Gate
    Gate -->|writes| Ev
    Gate -->|reads| Rv
    Gate -->|reads| Fd
    Feed -->|promotes| Fd
    Reviewer -->|reads| PR
    Reviewer -->|reads| Ev
    Reviewer -->|record command| Rv
    Reviewer -->|report| Rp
    Reviewer -->|ledger sync PR| Ledger
    Author -.->|read-only| Rp
```

## Data Flow

```mermaid
sequenceDiagram
    participant A as Author session
    participant G as Gate
    participant S as Store
    participant R as Reviewer session
    participant O as Operator
    A->>G: open or update pull request
    G->>S: write evidence/pr-<binding>.json
    G-->>A: check red, review-required, binding
    A->>R: request review (pull request number)
    R->>S: read evidence
    R->>R: spell-security-review at the exact commits
    R->>S: review record (pass only), report, ledger record
    R->>G: re-run on the same commits
    G->>S: read reviews/review-<binding>.json
    G-->>O: check green
    O->>G: merge
    R->>O: ledger pull request (no review needed)
```

## Testing Strategy

- Vitest, per `.arcane/governance/testing-standards.md`: 80% for new code, 95% for the record command, the ledger validator and the record-only rule, which are the paths the gate trusts.
- Unit: schema acceptance and rejection (free text, extra keys, wrong digests); record command refusals (missing evidence, other repository, binding mismatch, non-pass verdict writes no review record); renewal only on an identical binding; feed agreement and disagreement; the record-only rule against mixed changes, modified records and look-alike paths; threat-model resolution through the self-hosted manifest.
- Template tests in the style of `test/security-check.test.ts`: the rendered gate never checks out pull request code into an executed path, pins the CLI version, declares minimal permissions.
- Live acceptance, run once by sessions with the operator watching (SR-15): a pull request with a planted fake credential is blocked; a record written from an author environment is impossible or refused; a pull request that edits workflow files does not turn the check green.
- The 31-fix run (SR-16) is the system test.

## Security Considerations

- The reviewer reads untrusted pull request text while holding a write credential. Mitigation: D4's enumerated inputs, and `spell-security-review`'s existing rule to treat fetched content as data. Residual: a successful injection could still produce a false `pass`. The operator's manual merge remains the last check.
- Reviewer separation is by credential, not identity (D3). Stated, not hidden.
- Check-name reuse by an added workflow (D1). Stated, with the hardening path.
- The store holds finding detail for a public project. It must stay private, and its credentials must not be exposed to any job that runs pull request code. The gate runs none.
- Fork pull requests remain unable to pass.
- Per `.arcane/governance/threat-model.md`, this adds one new trust zone (the store) and one new privileged actor (the reviewer environment). The threat model file is updated in SR-13.

## Implementation Notes

- New modules follow the existing split: `src/modules/security-ledger.ts`, `security-review.ts`, additions to `security-refresh.ts`, `security-template.ts` and `security-readiness.ts`; commands registered in `src/index.ts` beside `security readiness`.
- No new runtime dependency.
- Every story that touches `src/assets/` runs `spell-bump` and `npm run check:self-host-parity`.
- Existing templates stay. The hosted ones are added as `github-pr-hosted` and `github-feed`.
- In the cloud container: `npm ci --ignore-scripts` before running the CLI from source, and the root-user test caveat recorded in project memory.

## Operator actions

Nothing below has been done. Each needs the operator, either because only he can or because he reserved it.

**Before SR-01 can finish**

- Create the private repository `codemagicianhq/arcane-security-store` (or name another).
- Create a cloud environment for reviews and add a write credential for the store to it.
- Say whether this repository currently allows `pull_request_target`, and whether he will re-allow it if blocked.
- Tell me the organization's GitHub plan and whether any self-hosted runners are registered.

**Before the gate goes live (SR-14)**

- Add the gate's store credential as an Actions environment secret, and the catalog digest as a repository variable.
- Approve adding the two workflows to `.github/workflows`.
- Approve the `security.threat_model` line in `src/assets/.arcane.json`.
- Confirm D6 (read-only store access for author sessions) and D8 (renewal).

**After the 31-fix test (SR-16)**

- Add the gate as a required check in the `protect main` ruleset.

Related: [[features/security-review-enforcement/PRD]], [[docs/plans/security-coverage/PLAN]], [[.arcane/governance/threat-model]], [[DECISIONS]].

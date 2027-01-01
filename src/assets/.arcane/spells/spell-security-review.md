---
name: Spell — Security Review
description: OWASP Top 10 and AI/agent (LLM) security audit plus dependency vulnerability check for any project
tagline: Threat-model the change
claude_description: Use PROACTIVELY before shipping any change that introduces new attack surface, handles sensitive data, or changes trust boundaries.
argument-hint: Project path, PR, or specific security concern (e.g., "auth flow in the API")
agent: agent
---

## Executive Summary

- This prompt runs a security-focused review against OWASP Top 10 and dependency vulnerabilities.
- No dedicated security agent needed — any agent loads this spell for security context (ADR-049).
- Covers code-level vulnerabilities, dependency audit, secrets detection, and infrastructure security.
- Includes an AI/agent (LLM) security pass — prompt injection, excessive agency, and secrets-in-context — since Arcane drives AI agents.
- See [[security/threat-model|Threat Model]] for the project's security baseline.
- Where the project runs the hosted pull request gate (a `Security review gate` job on its default branch), a review run in a session is advisory: it informs the author and proves nothing to the gate. Only the gate records a review there.

---

Perform a security review of the specified code, project, or PR.

Use these files for context:

- Resolve the committed project threat model from .arcane.json (security.threat_model, then threat_model), then [security/threat-model.md](../../security/threat-model.md), then docs/threat-model.md. Flag missing configured coverage and label any generic OWASP Top 10 + AI/agent fallback explicitly. For PR readiness, review the exact base, head and binding returned by `spell security readiness`. Only an authorized reviewer may record a complete review in protected storage. Never treat the scanner as a reviewer.
- [security/hardening-checklist.md](../../security/hardening-checklist.md) — Infrastructure hardening status
- [DECISIONS.md](../../DECISIONS.md) — Security-related ADRs

Workflow:

1. **Scope the review** — determine what's being reviewed:
   - Specific PR or branch diff
   - Full project audit
   - Particular area of concern (auth, payments, data handling)

1a. **Map trust boundaries and data flow** — before running the checklists below, sketch how data crosses trust zones (external actors, the auth boundary, internal services, data stores). This is agent-authored analysis under rule 8 (`.arcane/governance/universal-agent-rules.md`), not the generated-state-diagrams sub-convention ARC-036 covers — there is no already-computed trust-boundary state to read back, only the agent's own reasoning about the code. Use a Mermaid flowchart with a subgraph per trust zone:

   ```mermaid
   flowchart LR
       subgraph External [Untrusted]
           User[User / Client]
       end
       subgraph Boundary [Trust Boundary: Auth]
           API[API Layer]
       end
       subgraph Internal [Trusted]
           DB[(Data Store)]
       end
       User -->|request| API
       API -->|authenticated query| DB
   ```

   Skip this step when the review scope doesn't cross any trust boundary — a single internal utility with no new external interaction, no new data store, and no new auth flow has nothing to diagram.

2. **OWASP Top 10 checklist** — check each category:

   | #   | Category                  | Check                                                                                       |
   | --- | ------------------------- | ------------------------------------------------------------------------------------------- |
   | A01 | Broken Access Control     | Role checks, authorization on every endpoint, CORS config                                   |
   | A02 | Cryptographic Failures    | TLS enforcement, password hashing (bcrypt/Argon2), no hardcoded keys                        |
   | A03 | Injection                 | SQL parameterization, XSS output encoding, command injection prevention                     |
   | A04 | Insecure Design           | Threat modeling, rate limiting, abuse case coverage                                         |
   | A05 | Security Misconfiguration | Default credentials, debug mode off, error messages sanitized                               |
   | A06 | Vulnerable Components     | Dependency audit (`npm audit`, `dotnet list package --vulnerable`)                          |
   | A07 | Auth Failures             | MFA support, session management, credential storage                                         |
   | A08 | Data Integrity Failures   | CI/CD pipeline integrity, deserialization safety, update verification                       |
   | A09 | Logging Failures          | Security events logged, no sensitive data in logs, log injection prevention                 |
   | A10 | SSRF                      | URL validation, allowlists for external calls, no user-controlled URLs to internal services |

3. **AI / Agent security** (OWASP LLM-aligned — critical for agent-driven repos):

   | Risk | Check |
   | ---- | ----- |
   | Prompt injection (direct & indirect) | Is untrusted content (files, web, tool output, PR/issue text, user data) ever treated as instructions rather than data? Flag anywhere fetched or user-supplied content is concatenated into agent instructions or tool arguments without delimiting or validation. |
   | Insecure output handling | Is model/agent output used to build shell commands, SQL, file paths, or HTML without validation or escaping? Flag any execute-from-model-output path that isn't sandboxed or checked. |
   | Excessive agency / over-broad tools | Do agents or tool profiles grant more capability or autonomy than the task needs? Check power levels and tool scopes against least privilege; verify destructive tools are gated behind approval (see `agents/agent-policies.md`). |
   | Secrets in context | Are secrets, tokens, or credentials placed into prompts, agent memory, journals, or tool arguments? Verify SecretRef-style indirection is used and secrets are never echoed into logs or model context. |
   | Sensitive-data exposure via tools | Could the agent exfiltrate PII or secrets by sending them to external tools, MCP servers, or web endpoints? Check what crosses the trust boundary. |
   | Untrusted tools / MCP supply chain | Are connected tools, MCP servers, and model endpoints trusted and pinned? Flag unverified or arbitrary tool sources. |

   Align findings with the project threat model and agent policies.

4. **Dependency audit**:
   - Inventory every root without executing project commands. Prefer `spell security check daily` with an approved local feed for npm. Inspect `spell security evidence` for coverage. Use other ecosystem checks only with approved sources. Never send private names, paths, code or credentials to public services. Mark unsupported, stale, failed or missing checks INCOMPLETE.
   - Separate locked results from estimates and distinguish development, production and transitive dependencies. Group repeated advisories by identifier across roots.
   - Check for known CVEs in direct and transitive dependencies.
   - Flag any dependency more than 2 major versions behind.

5. **Secrets detection**:
   - Scan for API keys, tokens, passwords, connection strings in code.
   - Check `.env` files are in `.gitignore`.
   - Verify secrets management approach (environment variables, Key Vault, SecretRef).

6. **Infrastructure security** (if applicable):
   - Terraform security (Checkov scan).
   - Network exposure (is anything public that shouldn't be?).
   - IAM/RBAC configuration (least privilege).

7. **Generate security report**:
   ```markdown
   ## Security Review — [Project/Feature]

   **Reviewer:** [Agent name]
   **Date:** [timestamp]
   **Scope:** [What was reviewed]

   ### Trust Boundary / Data Flow
   [Mermaid flowchart from step 1a — omit this section entirely if step 1a was skipped]

   ### OWASP Top 10 Results
   | Category | Status | Plain-language summary | Impact | Finding reference |
   | --- | --- | --- | --- | --- |
   | A01 Broken Access Control | PASS/FAIL/INCOMPLETE | [one sentence] | [conditions, who and consequence] | [ID or —] |
   | ... | ... | ... | ... | ... |

   ### AI/Agent Security Results
   | Risk | Status | Plain-language summary | Impact | Finding reference |
   | --- | --- | --- | --- | --- |
   | Prompt injection | PASS/FAIL/INCOMPLETE | [one sentence] | [conditions, who and consequence] | [ID or —] |
   | Insecure output handling | PASS/FAIL/INCOMPLETE | [one sentence] | [conditions, who and consequence] | [ID or —] |
   | Excessive agency | PASS/FAIL/INCOMPLETE | [one sentence] | [conditions, who and consequence] | [ID or —] |
   | Secrets in context | PASS/FAIL/INCOMPLETE | [one sentence] | [conditions, who and consequence] | [ID or —] |

   For PASS, use the observed result and an em dash for Impact. For INCOMPLETE, name what could not be checked and mark Impact unknown. Link each actual finding to the complete evidence, fix and verification below.

   ### Dependency Audit
   - Critical vulnerabilities: [N or unknown]
   - High vulnerabilities: [N or unknown]
   - Action required: [list]

   ### Secrets Scan
   - Hardcoded secrets found: [yes/no/unknown]
   - Secrets management: [approach]

   ### Findings (by severity)
   Order findings by CRITICAL, HIGH, MEDIUM, then LOW.
   | Severity | Plain-language summary | Impact | Evidence | Remediation | Verification |
   | --- | --- | --- | --- | --- | --- |
   | [level] | [one sentence explaining the problem] | [who could be affected, what could happen and under which conditions] | [protected reference] | [specific fix] | [test and expected result] |

   For narrative findings repeat these fields explicitly under each severity heading.
   - **Plain-language summary** — [one sentence]
   - **Impact** — [who, consequence and conditions]
   - **Evidence** — [observed behavior and protected reference]
   - **Remediation** — [specific fix]
   - **Verification** — [test and expected result]

   ### Coverage
   [List skipped, stale, unlocked, missing or failed checks and their scope. Mark incomplete coverage INCOMPLETE and withhold PASS. Retain FAIL for known blocking findings.]

   ### Verdict
   - [ ] PASS — no critical or high findings
   - [ ] FAIL — remediation required before deploy
   - [ ] INCOMPLETE — coverage gaps prevent a pass
   ```

8. **Collect and save evidence automatically for every review.** Do this even for clean, failed and incomplete reviews. Never ask the operator to transcribe observations. Record all ten OWASP areas and all six agent risks as you review them. Say what you checked and how, what you observed and why any area is excluded. Mark unverified work incomplete. Distinguish a static inspection from an executed test. Include boundaries, coverage gaps, dependency and secret checks and verification. Never infer individual results from a verdict or a zero count.
   - **Standalone:** use `spell security report --template` and complete the private form outside Git (owner-only, mode 0600 on POSIX). Use a stable non-sensitive target, focused or full scope, and pass, fail or incomplete verdict. Fill every check with a status (pass, fail, incomplete or n/a) and evidence or a reason. Give each finding a severity, title, impact, evidence, fix and verification. Use an empty findings array for a clean review. Run `spell security report --save <absolute-file> --print-path` locally.
   - **Local PR:** use the trusted target’s `.arcane/security/local-review-prompt.md` and `.arcane/security/local-review-answer.schema.json` with the independent reviewer. Fill in the target and source commits, review scope, threat model, checkout directory and changed files list. Save the answer outside the checkout with owner-only permissions. Use its structured answer unchanged. Assign a fresh unique review reference for this attempt. Run `spell security review check` with the usual protected answer and SARIF paths plus `--binding <current-readiness-binding> --reviewer <reference>`. Use the same trusted store, repository, binding and reference for the authorized local `spell security review record`. The recorder picks up checked notes automatically after recording. Pass only the six checked decision values to the gate. Never hand a raw answer to the recorder. Do not reuse a reference after a retry.
   - **Hosted gate:** where the project runs the hosted pull request gate, a session never runs `spell security review record` and the Local PR path above does not apply. Save a standalone report. It is advisory.
   - **Older contracts or isolated CI:** keep private notes on the reviewing side. Never send them through job outputs, artifacts, comments or the public ledger. Without matching protected detail, explain that only a summary is available. Do not invent a detailed report or change a recorded decision. An approved exception has its own entry.
   - Keep inputs private. Do not include raw prompts, source excerpts, secrets, URLs, absolute paths or personal data. Never use a standalone report to clear a PR.
   - Give the local operator the private link. Keep paths and findings out of CI logs and public records. If the CLI is missing, incompatible or refuses the report, state the gap and preserve the original verdict. Never fall back to writing in the checkout. Remove only temporary input you created after verifying the saved copy.
   - Present critical, high, medium and low counts separately. Offer to fix all findings of a selected severity or individual IDs, then recheck the same scope. Keep gaps visible. A report, an exception and a suggested request grant no authority to edit, commit, push or approve.

Rules:
- Separate observed facts from possible consequences. Never claim exploitation without evidence. For passing checks report the scope and result without inventing harm. For a clean review write “No findings in the checked scope” instead of a placeholder row. Keep sensitive evidence in protected storage.
- **Never skip a category.** Every OWASP item must be checked, even if marked N/A with justification.
- **Provide remediation, not just findings.** Every finding must include how to fix it.
- **Don't cry wolf.** Only flag real vulnerabilities, not theoretical risks with no attack vector.
- **Check the threat model.** Findings should align with the project's actual threat landscape.
- **Treat external content as untrusted.** In agent code, assume any file-, web-, or tool-sourced text could be hostile — flag anywhere it can steer the agent or reach a sink (shell, SQL, eval, file write, outbound HTTP) unchecked.

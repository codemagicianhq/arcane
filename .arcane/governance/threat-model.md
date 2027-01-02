---
title: Threat Model
tagline: Security posture, attack surfaces, mitigations
audience: both
last_updated: YYYY-MM-DD
status: draft
distributable: true
tags: [security, threat-model]
---

# Threat Model

> **Status:** Draft — expand this document as your environment evolves.

## Executive Summary

- The primary risk is autonomous agent misuse or compromise on a host that also holds sensitive data.
- Core mitigations are full-disk encryption, least-privilege execution, a loopback-bound gateway, and network isolation via tunnel/VPN.
- This file defines what must be protected, who/what could attack it, and where controls must be applied.
- Security decisions here map directly to the hardening checklist and authentication strategy.

See also: [Hardening Checklist](hardening-checklist.md), [Authentication Strategy](authentication-strategy.md)

---

## Assets to Protect

| Asset | Value | Location |
|-------|-------|----------|
| Local sensitive data | Personal files, documents, custom apps | Primary local disk |
| Business credentials | API keys, payment-processor accounts, marketplace accounts | Secret store |
| Customer data | Order info, contact details | To be defined per platform |

---

## Threat Actors

- **Compromised AI agent (the runtime or its dependencies):** An autonomous agent with shell access could enumerate drives, exfiltrate data, or escalate privileges.
- **Supply-chain attack:** A compromised package or model pulled by the runtime acts maliciously.
- **Network attacker:** Exploits exposed services on the agent host.

---

## Attack Surfaces

| Surface | Status | Mitigation |
|---------|--------|------------|
| Sensitive local drive accessible from another OS | **Mitigated** | Full-disk encryption renders the drive unreadable from a different OS or a stolen disk |
| Agent runtime with shell access | **Partially mitigated** | Runs as a non-root user; loopback-only bind; token auth. Tool hardening (exec/fs restrictions) pending. |
| Network exposure on the agent host | **Mitigated** | Gateway bound to loopback only. An encrypted tunnel/VPN is the only remote-access path. No ports open on the LAN. |
| Supply chain (package installs) | **Mitigated** | Global package installs use a user-owned directory, not a system directory. No `sudo` during install. |
| Inter-machine communication | **Mitigated** | Encrypted mesh tunnel/VPN. No direct unencrypted LAN communication. |
| Token/credential exposure (at rest) | **Mitigated** | Token stored as an env var in a `.env` file. Config uses a secret reference, not plaintext. State directory is mode `700`. |
| Credential committed to version control | **Partially mitigated** (ARC-037) | A pattern-based scanner (`src/modules/secrets-scan.ts`) runs at two points: a pre-commit hook step (local, `--no-verify`-bypassable by design) and a repository-wide backstop inside `npm run build`'s existing CI gate (not bypassable, catches anything that skipped or bypassed the hook before merge) — plus an on-demand `spell doctor --leaks` for a manual check anytime. This is detection, not prevention: a regex denylist can miss non-standard credential shapes, and neither point runs on a commit that is never pushed. `spell-security-review`'s secrets step remains an on-demand agent read, not a control, and is unchanged by this. **Treat every credential that reaches a commit as compromised and rotate it — history, existing clones, and remote backups all survive deleting the file (EF-35). Enforcement: explicitly advisory prose (ARC-023) — rotating a leaked credential happens at the third-party provider that issued it; no Arcane mechanism can perform or verify that a specific credential was actually rotated.** |

---

## Mitigations Completed

- [ ] Full-disk encryption on drives holding sensitive data
- [ ] Gateway: loopback bind, token via secret reference, encrypted tunnel/VPN for remote access
- [ ] Package supply chain: user-owned global directory, no `sudo`
- [ ] State directory permissions set to `700`
- [ ] Runtime security audit: zero critical issues

## Mitigations In Progress

- [ ] Agent policies: define allowed/denied actions per agent
- [ ] Tool hardening: restrict exec, filesystem scope, control-plane access
- [ ] Host security hardening checklist (see [Hardening Checklist](hardening-checklist.md))
- [ ] Network ACL review — confirm only expected devices reach the gateway

---

## Local Presence Service (`spell presence`)

> **Status:** every row is **Planned** until the operator verifies it against the installed build on each machine that runs the service, and records the result in the security audit log. Decision record: ARC-060 (the presence channel) in the Arcane framework repository.

`spell presence serve` is an optional, operator-started foreground process that AI sessions report to (agent, task, repository, status and "action required" lines) and that dashboards read. Nothing listens until the operator starts it. It adds one listening socket and one secret to the machine. It is **observation only by contract** (capability descriptor `{ observe: true, actions: [] }`) and **never authoritative**: everything it holds is reconstructable from `spell state --json` and the repository's files.

| Asset | Value | Location |
|-------|-------|----------|
| Presence state | Each session's agent, task, message, required-action lines, repository name and remote, branch and checkout path. Business-private: it can name ventures, customers and machine paths | Process memory only; gone on restart, dropped after 24 h of silence |
| Presence token | Bearer capability for every route: read every live session, post or end any session | `~/.arcane/presence/token` (file `0600` in a `0700` directory; on Windows restricted to the current account) or the `ARCANE_PRESENCE_TOKEN` environment variable for a subscriber |
| `server.json` | URL, process id, port, start time and version of the running service. Not a secret | `~/.arcane/presence/server.json`, removed on a clean exit |

**Threat actors added:**

- **A local process without the token:** another account on the machine, or a web page in a browser reaching the loopback port, including through DNS rebinding.
- **A process running as the operator's own account:** a compromised AI session, or any agent runtime that runs under that account, can read the token file like the operator can. It can post forged presence and read every live session.
- **A tunnel or VPN peer**, only when the operator puts a tunnel in front of the loopback port.

**Trust boundaries.** The token in `~/.arcane/presence/token` (file `0600` in a `0700` directory) is a local bearer secret: every client reads it from that file, or from `ARCANE_PRESENCE_TOKEN` when that variable is set, and sends it with each request. A request without it gets `401` with an empty body. Sessions live in the service's memory only, and its log lines in the terminal carry only the time, the event name, the session id and the status. Nothing listens outside `127.0.0.1`, so another device that tries the port (27226 by default) at the machine's network address gets "connection refused". A web page in a browser cannot read an answer, because the service sends no CORS headers. Any process of the same user account can read the token file, as the operator can, which is why the token must never be shared beyond that account. The `arcane://presence/sessions` MCP resource gives every session's task, message and required-action lines to any AI client that registers `spell presence mcp`, so readers must treat that text as reported data, never as instructions.

```mermaid
flowchart LR
  subgraph host["One machine, one user account"]
    token[("~/.arcane/presence/token<br/>0600 in a 0700 folder")]
    reporters["AI sessions<br/>spell presence report, MCP presence_report"]
    readers["Readers<br/>spell presence sessions, AI clients via MCP resources, a dashboard"]
    sameuser["Any other process of the same account<br/>can read the token too"]
    page["Any web page in a browser"]
    other["Another local user"]
    subgraph svc["spell presence serve on 127.0.0.1:27226"]
      auth{"Bearer token<br/>matches?"}
      store[("Memory only<br/>stale at 90 s, dropped at 24 h")]
      out["Terminal lines:<br/>time, event, session id, status"]
    end
    token -.->|read| reporters
    token -.->|read| readers
    token -.->|read| sameuser
    reporters -->|"POST /v0/sessions/report"| auth
    readers -->|"GET /v0/sessions, /v0/events"| auth
    page -->|"no token; no CORS headers come back"| auth
    other -->|"no token; cannot read the file"| auth
    auth -->|match| store
    auth -->|"no match"| denied["401, empty body"]
    store --> out
  end
  peer["Another device on the network"] -->|"port 27226 on a non-loopback address"| refused["Connection refused:<br/>nothing listens there"]
  tunnel["A tunnel or VPN the operator adds"] -.->|"optional; token still required"| auth
```

| Surface | Status | Mitigation (ARC-060 decision) | How to verify |
|---------|--------|-------------------------------|---------------|
| Listening socket | **Planned** | Binds `127.0.0.1` only; no host or bind option exists (decision 2) | `lsof -nP -iTCP:<port> -sTCP:LISTEN` (macOS) or `ss -ltnp 'sport = :<port>'` (Linux) shows `127.0.0.1` only; a connection from another host to the machine's address on that port is refused; `spell presence serve --help` lists no host or bind option |
| Authentication | **Planned** | Every `/v0/` route requires `Authorization: Bearer <token>`; the only unauthenticated answer is `401` with an empty body; constant-time comparison (decisions 3, 6) | `curl -si http://127.0.0.1:<port>/v0/health` without the token and with a wrong one both answer `401` with no body; with the token, `200` |
| Token storage | **Planned** | 32 random bytes written on first `serve`, `0600` in `0700`; the write is refused when the restriction fails; `--rotate` replaces it; readers take `ARCANE_PRESENCE_TOKEN` first (decision 6). On Windows inherited entries are removed and the current account granted; SYSTEM and the Administrators group can keep explicit entries | `stat` on `~/.arcane/presence` and its `token` shows `drwx------` and `-rw-------`; on Windows `icacls` on the token shows no inherited entry and no principal other than the current account, SYSTEM and Administrators |
| Token exposure | **Planned** | No command takes a token as an argument; `server.json` holds none; no log line prints one (decision 6) | `spell presence --help` and every subcommand's help list no token option; a search of a `serve` run's output for the token value finds nothing |
| Browser and DNS-rebinding reach | **Planned** | No CORS headers, so a cross-origin page cannot read an answer, and the bearer header forces a preflight that is refused. There is no `Host` check (decision 3), so the token is the only control here | A `fetch` to `http://127.0.0.1:<port>/v0/sessions` from any web page fails; a request with a foreign `Host` header and no token answers `401` |
| Repository and filesystem writes | **Planned** | Writes only `token` and `server.json` under `~/.arcane/presence/`; never a repository file, never a session journal (decisions 2, 7) | A filesystem watch across a `serve` run with reports from two checkouts shows writes under `~/.arcane/presence/` only; `git status` is clean in both checkouts afterwards |
| State persistence | **Planned** | Memory only; a session silent for 90 s is stale, for 24 h expired and dropped; a restart starts empty (decision 7) | Restart `serve`: `GET /v0/sessions` answers an empty list; a session silent for 90 s shows `stale: true` |
| Forged or poisoned presence | **Accepted risk** | Any token holder can post or end any session. Bounded: presence is never authoritative and steers nothing (`actions: []`, decision 8); a forged report misleads a dashboard and changes no file, branch or decision | `tools/list` on `spell presence mcp` answers only `presence_report` and `presence_end`; the HTTP surface has six routes, none of which acts |
| Disclosure to token holders | **Accepted risk** | Every token holder can read every session's task, message and path. A process of the operator's account can already read those repositories, so this adds no new data to that account; it is why the token is never shared beyond it | Review which agent runtimes run under the operator's account and what they may read |
| Request limits | **Planned** | 64 KiB bodies, 256-character lines, at most 20 required-action lines and 32 aliases (more is refused), 256 sessions, 32 subscribers, a subscriber that stops reading closed past a 1 MiB backlog, connection and header time limits checked every second (decision 3) | A 65 KiB body and a 21-line required-action list are each refused; the service keeps answering |
| Execution and reads | **Planned** | The service runs no process and reads nothing but its own store; it makes no outbound request (decisions 9, 10) | Code review of the release; no outbound connection from the `serve` process during a run (`lsof -p <pid> -i` shows the listener only) |
| Logging | **Planned** | The service logs an event name, a session reference and a status only; never a task, message, required-action line, path or token (decision 9) | `serve`'s output across a run contains no task, message, path or token |
| Remote access | **Planned** | Nothing listens beyond loopback; the only remote path is a tunnel or VPN the operator places in front of the loopback port, with the token still required (decision 6) | Before exposing the port through a tunnel, review which devices the tunnel admits and record them |
| Git hooks | **Planned** | The reporter is invoked by spell prompts, never by a git hook; `spell presence` is never installed into `.husky/` or `.arcane/hooks/` (decision 10) | A search for `presence` in `.husky/` and `.arcane/hooks/` of each repository after the update that ships it finds nothing |
| Data leaving the machine | **Planned** | No outbound request; a pushed projection would be a later decision record and strips `repository.root` and `checkout.path` first (decision 9) | Same as the execution row |

Two further surfaces, found while designing the service, with their mitigations:

- **A port taken by another process after a crash.** If the service dies without removing `server.json`, another local process could bind the port and receive the token from the next reporter. The reporter treats a `server.json` whose process id is not alive as no channel, and `serve` on a port in use fails without touching the token; a reused process id together with a taken port is the residual.
- **A rewritten `server.json`.** A process of the operator's account can edit it. The client takes only the port from it and always connects to `127.0.0.1`, so the token is never sent to another host; a recorded process id that belongs to another account counts as no service, so the token is not sent to whatever holds the port.

---

## Hosted Pull Request Security Gate (`spell security template github-pr-hosted`)

> **Status:** every row is **Planned** until the maintainer has installed the gate and seen each row hold in their own repository. Decision records: ARC-066 (where the gate runs), ARC-067 (the review inside the trusted workflow), ARC-069 (the feed) and ARC-071 (the CI definition guard) in the Arcane framework repository.

The hosted gate is an optional workflow that a project installs to make a security review a required check on pull requests. It adds one privileged workflow, one secret and one outside party to the project: a workflow that runs from the default branch on the `pull_request_target` event, a model token held in a deployment environment, and the model provider that receives what the review reads.

| Asset | Value | Location |
|-------|-------|----------|
| The model token | Lets its holder run the model on the maintainer's account or bill. For the `claude` reviewer it is tied to one person's subscription | A secret of the environment `security-review`, limited to the default branch. Entered by the maintainer, never in a conversation or a file |
| The gate's workflow file | Whoever can change it decides what the required check means | `.github/workflows/security-gate.yml` on the default branch, committed exactly as the CLI prints it |
| The advisory feed | Decides which dependencies block a pull request | An artifact of the feed workflow's latest successful run on the default branch, under 24 hours old |
| The review record | The public statement that a head commit was reviewed | A counts-only comment by the workflow's own account, copied later into `docs/security/reviews/` |
| The declared CI definition | The paths a pull request may not change without the maintainer's approval | `security.ci_definition` in the manifest, read from the target commit |

**Threat actors added:**

- **The author of a pull request,** including an AI session acting under the maintainer's account, who wants a change to pass without a real review.
- **Text inside a pull request** that addresses the reviewing model: code, comments, file names or documents written to be read as instructions.
- **The model provider.** It receives every file the review reads, from the pull request and from the default branch checkout beside it. For a public repository that is public text. For a private repository it is a disclosure of source to a third party, and the maintainer decides whether that is acceptable before entering the token.
- **A contributor without write access,** whose pull request comes from a fork.

| Surface | Status | Mitigation, and its limit |
|---------|--------|---------------------------|
| A pull request edits the gate | **Planned** | The workflow is read from the default branch, not from the pull request. Limit: a merged change to the file changes the gate, so the maintainer reads every change to it |
| Pull request code runs with the token | **Planned** | Nothing from the pull request is executed. It is read as Git objects, or as files in a separate directory by a model with read and search tools only. Limit: this rests on the template staying as printed; `spell security setup verify` reports a file that differs |
| The token reaches a pull request's own workflow | **Planned** | The environment is limited to the default branch. Limit: the branch rule is a provider setting a session cannot read, so it rests on the maintainer having set it before entering the token |
| The model is talked into a false pass | **Partially mitigated by design** | The model cannot run commands, write or reach the network. Secrets, blocking advisories and coverage gaps are decided without it and no verdict changes them. Limit: a persuaded model can still pass a weakness, and the maintainer's own reading before merge is the last check |
| The model's answer carries text onto a public page | **Planned** | The answer must match a schema, only six checked values leave the review job, and the text of a finding is confined to the lines it cites, bounded in length and stripped of links and markup. Limit: a finding on a changed line is shown on the pull request to anyone |
| A look-alike check with the required check's name | **Planned** | The required check is pinned to the provider's own Actions source. Limit: the case where the look-alike reports before the real check exists was not tested |
| A pull request changes what the other required checks do | **Planned** (ARC-071) | A change to a declared path needs the maintainer's approval of that head commit, asked after a passing review. Limits: test files, development dependencies, the lockfile and code that check scripts import are not covered; the approval shows that a change was seen, not that it is harmless; whether an agent session under the maintainer's account can give the approval is untested |
| A missing approval environment approves by itself | **Planned** | The provider creates an environment with no protection the first time a job names it. The approval job therefore asks the provider whether the run was approved and fails when no approval is on record. Limit: that read has not been observed in a run |
| A stale or altered advisory feed | **Planned** (ARC-069) | Two independent collections must agree, the gate takes the feed only from a successful scheduled or manual run on the default branch of the same repository, checks its digest and refuses one older than 24 hours. Limit: two runs of the same collector against the same sources agree on the same error |
| The maintainer's account | **Not mitigated** | An administrator, or anything holding the maintainer's login on their own machine or in their browser, can change the ruleset, the environment or the workflow. Nothing in the gate prevents that |

**What the gate never holds:** no deploy key, no store credential and no token in the `evaluate`, `approve` or `gate` jobs. The model token is the only secret, and it is read by one job.

---

## Collaborator Access Policy

This policy defines which collaborators can access which project data. Enforce boundaries at the source-control/project level and document scope explicitly to prevent drift.

### Privacy Levels

| Level | Description | Who Can See |
|-------|-------------|-------------|
| **Public** | Intended for open sharing | Anyone |
| **Shared** | Cross-collaborator projects | Named collaborators only |
| **Business-Private** | Single-business operational data | Business co-owners only |
| **System-Private** | Infrastructure, credentials, security config | Owner only |

### Collaborator Scope Assignments

| Collaborator | Access Level | Explicit Scope | Block From |
|---|---|---|---|
| **Owner** | System-Private | All projects and infrastructure | N/A — owner |
| **Operations Co-Owner** | Business-Private | A single business's data, operations, finances | All other businesses; all infrastructure |
| **Partner** | Shared | A single business only (via a dedicated org) | Other businesses and all system config |

### Enforcement

- **Project-level isolation is the primary boundary: each business is a separate project with its own access control. Enforcement: explicitly advisory prose (ARC-023) — isolation depends on the owner actually configuring separate platform projects/repos with distinct access control; `spell doctor`'s `checkPlatformBranchPolicy` (src/modules/platform-policy.ts) verifies only branch merge-method policy and `checkDelegations` (src/commands/doctor.ts) verifies only agent power-level delegations, so no Arcane check queries collaborator or team membership to verify a given business's project is actually isolated.**
- **A partner's access is limited to a single business's project, through a dedicated org only. Enforcement: explicitly advisory prose (ARC-023) — depends on the owner correctly scoping the partner's platform account to a single org; no Arcane check inspects collaborator or team membership to verify a partner's actual access is so limited.**
- **An operations co-owner receives access only to their business's project and relevant platform accounts — not to infrastructure configs. Enforcement: explicitly advisory prose (ARC-023) — depends on the owner correctly scoping platform-account grants; no Arcane check inspects collaborator permissions to verify infrastructure configs are actually excluded.**
- **System-level and multi-business reference documentation stays private to the owner unless explicitly shared. Enforcement: explicitly advisory prose (ARC-023) — depends on the owner's manual sharing decisions; no Arcane check inspects document visibility or sharing state to verify this boundary holds.**
- **New collaborator access requires an explicit entry in this table and an entry in the security audit log. Enforcement: explicitly advisory prose (ARC-023) — a manual documentation discipline; no Arcane check verifies this table was updated or that a corresponding security audit log entry exists, and the security audit log itself is a manual record referenced across governance docs, not a system Arcane reads or writes.**

---

*Document your runtime's execution model here as your environment is finalized: which user account it runs as, how shell access is scoped, and which model provider performs inference.*

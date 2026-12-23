---
title: "Dependency security and advisory workflows"
date: 2026-12-22
tags: [journal, security, cli]
---

# Dependency checks and advisory review

## Session: Dependency coverage and offline advisories

### Prompt Context

Make dependency coverage visible to maintainers, support offline advisory review and keep expensive work out of session startup.

### What Got Done

1. Added discovery of independent package roots and lockfiles without executing project tools. Added regression coverage for nested projects.
2. Added cached results to status, JSON state and session opening. Reported skipped, stale, unlocked and failed checks separately.
3. Added daily and weekly checks, inactive provider examples and shared pull request readiness checks. Added summary and impact guidance to security reviews. See [PR #508](https://github.com/codemagicianhq/arcane/pull/508).
4. Improved npm dependency coverage and introduced offline advisory import in [PR #509](https://github.com/codemagicianhq/arcane/pull/509).
5. Added export preparation from GitHub advisories and public npm metadata in [PR #510](https://github.com/codemagicianhq/arcane/pull/510).
6. Separated feed staging from promotion and reduced weekly review noise in [PR #511](https://github.com/codemagicianhq/arcane/pull/511).

### Lessons Learned

#### Report incomplete checks explicitly

A skipped or stale check leaves a gap. Displaying that gap lets reviewers decide what needs fresh evidence. See the [security coverage plan](../docs/plans/security-coverage/PLAN.md).

### Open Items Carried Forward

Keep recurring checks opt-in. Each project needs to select its own runner and approve its advisory feed before scheduling checks.

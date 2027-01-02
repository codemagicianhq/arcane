---
name: Spell — Security Setup
description: Guide a maintainer through turning on the enforced pull request security review (the hosted gate), one step per turn, checking after each step with `spell security setup verify`. The maintainer makes every settings change and enters every secret; the agent explains, prepares files for commit, and verifies.
tagline: Turn on the enforced security review, step by step
claude_description: Use PROACTIVELY when a maintainer wants pull requests to require a security review, asks how to set up the hosted gate, or when `spell security readiness` or `spell security setup verify` reports that the gate is not set up.
argument-hint: Optional, the reviewing provider (claude or codex) and the path of a facts file, for example "claude --facts .arcane/setup-facts.json"
agent: agent
---

This prompt is the Arcane `spell-security-setup` spell. Read [`.arcane/spells/spell-security-setup.md`](../../.arcane/spells/spell-security-setup.md) and follow it as the complete workflow.

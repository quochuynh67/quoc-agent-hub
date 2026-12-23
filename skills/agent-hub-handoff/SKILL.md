---
name: agent-hub-handoff
description: Continue or review the Agent Hub pilot from its shared repository and artifact manifest, preserving evidence, setup boundaries, and a clear handoff for the next contributor.
---

# Agent Hub handoff

Use this skill when a teammate opens the Agent Hub pilot link and wants to understand, run, or continue its work.

Read the project [README](../../README.md) and [artifact manifest](../../artifact-manifest.example.json). The README is the source of truth for behavior and setup; the manifest is the proposed portable handoff record, not a deployed registry.

For a requested change, identify the current commit, affected source and observable behavior. Reproduce with `npm ci && npm run build` in `web/`; run the relevant tests for code changes. Record in the handoff what changed, the evidence, the test result, and what the next person must configure locally.

Keep `config.local.json`, `data/local/`, credentials, contact caches, chat content, logs, and QR images out of commits and shared previews. A GitHub link lets others inspect and clone this pilot; live Lark and agent execution require their own authorized host and credentials. Do not claim the company wide runtime in tiers 2–3 exists until it can be demonstrated.

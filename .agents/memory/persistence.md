---
name: Optional persistence
description: Database fallback and durability behavior for the free-tier game build.
---

The API must explicitly initialize the optional database adapter before loading profile or match state. Critical gameplay, reward, and purchase writes should be awaited before returning success so a process restart cannot lose the acknowledged mutation.

**Why:** The free Render build may intentionally run without `DATABASE_URL`, while Replit development has PostgreSQL available; the same server must support both modes without silently dropping writes.

**How to apply:** Keep the memory fallback for no-database deployments, but call persistence initialization during startup and await writes that affect a user-visible balance or match state.
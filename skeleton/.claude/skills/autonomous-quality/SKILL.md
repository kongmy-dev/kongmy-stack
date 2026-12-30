---
name: autonomous-quality
description: Two-tier quality assurance for autonomous agentic coding — fast deterministic gates on every commit (types, lint, invariants, token lockdown, responsive checks) plus an optional Dual-Critic (Code + Visual) review gate for major milestones and new screens.
---

# Autonomous Quality & Design Gate

Autonomous coding agents pass typechecks and unit tests while still shipping silent invariant leaks (float math, raw CSS values, leaked console logs) or generic SaaS layouts that miss the product's visual language. Solve this with two tiers:

1. **Tier 1 · Deterministic Gates (every edit & commit)** — fast (<1s), zero-flakiness mechanical enforcement.
2. **Tier 2 · Dual-Critic Review (major milestones only)** — optional fresh-context Code Critic + Visual Critic run once per large deliverable, never on every small slice.

---

## Tier 1 · Deterministic Guardrails (Always On)

Wire these into `pre-commit`, CI, and agent post-edit hooks so mistakes fail while context is warm:

1. **Strict Type & Lint Baseline:** `tsc --noEmit` + `biome check --error-on-warnings` + dependency boundary checks.
2. **Code-Shape & Diff Invariants Gate:** Run a fast script on added/changed lines blocking:
   - Native `Number()` / `parseFloat()` / `.toFixed()` on money, rates, or quantities (enforce decimal value objects).
   - Direct `Intl` / `toLocaleString` formatting outside the shared `format` module.
   - Live-clock UTC date slicing (`toISOString().slice(0, 10)`) where business-timezone dates are required.
   - Route handlers importing DB tables or opening transactions directly (enforce route → service boundary).
   - Raw `#hex` colours, arbitrary `[Npx]` Tailwind values, `dangerouslySetInnerHTML`, or `console.*` in runtime code.
   - Focused or skipped tests (`.only`, `.skip`, `.fixme`).
3. **CSS Design-Token Lockdown (Tailwind v4):**
   - Reset unmapped namespaces at the top of `@theme` (e.g. `--color-*: initial;` and `--text-*: initial;`, re-exposing only semantic tokens plus `white`/`black` if needed) so default palette utilities (`bg-slate-100`, `text-emerald-600`) cannot silently slip in.
4. **Responsive Overflow Smoke Check:**
   - Maintain a Playwright phone-fit test (`360–390px` width) asserting `document.documentElement.scrollWidth <= document.documentElement.clientWidth` across every app route and primary form dialog.

---

## Tier 2 · Optional Dual-Critic Gate (Major Work Only)

Invoke once per **major milestone** (new screen, multi-phase workflow, or architecture overhaul) — not on small patches.

### Prerequisites
- Every Tier 1 deterministic check and affected unit/e2e test is green.
- The repo maintains a concise design spec (instantiated from `docs/design.md.template`) defining:
  1. Aesthetic stance & density
  2. Layout & spatial grammar (desktop vs compact vs phone breakpoints, sticky bars, sheets/dialogs)
  3. Semantic colour & typography hierarchy (including `tabular-nums` for figures)
  4. Domain-native component patterns & empty states
  5. Voice/copy rules
  6. Explicit UI anti-patterns to reject

### Run Two Fresh-Context Critics in Parallel (Read-Only)

1. **Code & Domain Critic:** Reviews `git diff <base>..HEAD` plus connected callers without seeing the implementation chat. Reports **Blocking** (auth/tenancy gaps, split transactions, decimal/timezone bugs, migration hazards) and **Should fix** (unused exports, missing isolation/error tests).
2. **Visual & Design Critic (UI milestones):** Captures live screenshots against realistic seeded data at **`1440×900`**, **`900×800`**, and **`390×844`** across roles and key interactive states (view, edit, open dialog/sheet, empty state). Compares directly against the project's design spec (from `docs/design.md.template`) and any reference mock, flagging **Visual Blocking** issues (horizontal overflow, wrong role visibility, generic SaaS card bloat, missing domain visualisations, unreadable hierarchy) vs **Polish**.

### Exit Criteria
- Main session fixes all **Blocking** and **Visual Blocking** findings (critics never edit or commit).
- Re-run Tier 1 deterministic checks and affected tests before committing.

# CLAUDE.md — kongmy-stack

Public (BSD-3) full-stack **template system** for KONGMY Digital Solutions. This repo is the clone-point + module source for all new product/client projects. It is **not a framework and not a published package** — consumers clone the skeleton and vendor modules as owned source, then diverge freely.

Construction with live consumers: build order is whatever a consumer pulls next. No speculative modules, no message broker, no Turbo; escalation triggers on evidence.

---

## Why this exists (summary)

Seven prior projects rebuilt the same platform code (validation, error envelopes, tenancy, queues, auth wiring, API clients) with different answers each time. This repo freezes those decisions **once**. Two principles carry everything:

1. **Contract-first zod SSOT** — every operation is a zod contract + a service function. From that one definition: Hono route, OpenAPI doc, MCP tool schema, generated TS/Kotlin clients, form validation, URL param validation.
2. **Nothing we maintain is a versioned dependency of anything we build.** All platform code (backend modules and UI components) moves as vendored source. No npm treadmill, per-project divergence is free. This is the only distribution model that survives a one-person maintenance budget.

First consumer and forcing function: **a private POS product** — build order = whatever it needs next. Nothing enters this template that a real product didn't pull.

## Locked architecture (condensed — do not relitigate)

- **HTTP:** Hono. Runtime-neutral code only (WinterCG APIs) in core + API; runtime-specifics behind two seams: one config module, one storage adapter. Bun + Node home; Workers up-target.
- **Contracts:** `packages/contract` — **imports only `zod`, never the OpenAPI adapter** (keeps adapter swappable). Adapter: `@hono/zod-openapi`, pending spike vs zod v4; fallback `hono-openapi`. No route without a contract schema. Never hand-write an API client.
- **Errors:** one envelope + `AppError` subclasses → HTTP map, defined once in skeleton. Frontend maps `VALIDATION_ERROR.details.field → form.setError(field)`, else toast.
- **Layering:** routes → service functions → drizzle repo functions. `ctx = { db, tenant, user, env }`. No controller classes, no DI factories. Fakes behind the same interfaces for tests. Enforced by dependency-cruiser in CI.
- **DB:** Postgres at every altitude — PGlite (embedded/tests) → local → Neon. Drizzle constant. D1 only when Workers-native, same adapter seam. Tenancy: `withScope(org, branch)`, RLS-ready.
- **Queue:** ONE enqueue/worker interface, three impls: pg-boss (server PG) · minimal SQL (PGlite/embedded) · CF Queues (Workers).
- **MCP:** tool = route = same service, different transport. `registry.execute()` single audited command door; tools are business verbs, coarser than CRUD. Autonomy gate: suggest → assist → auto (outbound returns draft unless auto). `ToolResult {ok, summary, data}` — summary written for the LLM.
- **Core:** TypeScript, pure, zero I/O. KMP core is an optional variant for mobile-sharing projects only.
- **Frontend:** TanStack Router (file-based, typed search params) + TanStack Query. Forms: react-hook-form + `zodResolver(contract.X)`. State rule: server→Query, URL→search params, rest→zustand sparingly. `features/` folders (route pieces + queryOptions + forms + columns together).
- **UI:** vendored components pulled from the **sapphire-ui registry** (see Boundaries). Sapphire tokens (`theme.css`) are the default skin; reskin per client via token overrides, never by forking upstream.
- **Coding standard:** `skeleton/.claude/skills/typescript-bun-standard` — every rule names its check; clones inherit it.
- **Tooling:** Bun (pm/runtime/test/workspaces) · Biome · dependency-cruiser · fast-check (money/domain) · no Turbo. `bun run ci` = format + typecheck + boundaries + contracts + skill-refs + tests. The workflow runs `bun run ci`, not a restatement of it — one definition, or they drift.
- **Money:** VO module (`decimal.js` internal), wire = integer minor units.
- **Next.js:** never in this repo — only for public SEO surfaces, which are out of template scope.

## The 8 marriage seams (frontend ↔ backend, all off `packages/contract`)

1. contract → OpenAPI → generated TS client (`apps/web/src/lib/api.ts` + thin ApiError mapper)
2. per-resource `queryOptions` factories consuming that client
3. DataTable ↔ contract pagination: one set of limit/offset/sort/filter names across API validation, table state, URL params
4. forms via `zodResolver(contract.X)`
5. Router search params validated by contract query schemas (a shareable URL is a valid API query)
6. error envelope → form/toast mapping, mechanical
7. auth seam both halves: server `getSession(ctx)` ↔ client session hook + `beforeLoad` guards (BetterAuth default; Keycloak/OIDC variant documented)
8. scaffold: `bun create` → archetype → modules copied → UI vendored from registry → seam-complete start

## Repo layout (target)

```
skeleton/            # the clone-point: apps/{api,web}, packages/{contract,core,db}
                     #   biome.json · tsconfig.base.json · .dependency-cruiser.cjs
                     #   bun workspaces · CI · docs/adr pre-seeded with the locked decisions
modules/             # copyable source: queue/ events/ agentic/ money/ connector/
scripts/add.ts       # `bun scripts/add.ts <module>` — copies module, patches workspace
registry/            # LATER: shadcn-format manifests for file items (earn it after modules proven)
```

**Archetypes** = module selection, not separate templates: `saas` (base+queue±agentic) · `platform` (base+queue+events+money+sync) · `middleware` (base−web+queue+connector).

## Source material (adapt, don't import)

| What | Where | Notes |
|---|---|---|
| events envelope + HLC + outbox · `withScope` RLS · `registry.execute()` · Money VOs | A private consumer product + `docs/` ADRs | Build the generic versions HERE; consumers then pull them via `scripts/add.ts` |
| tenant repo · autonomy gate · tools/MCP shape | A private reference implementation | Derive tool inputSchema from zod, not hand-written JSON Schema |
| connector pattern: canonical model, fake gateways, sync jobs, verify-invariant scripts | A private middleware reference | For the `connector` module (later phase) |
| admin blocks reference | Public shadcn admin-dashboard template | Blocks are imported via sapphire-ui, not directly here |

## Boundaries (hard rules)

- **Zero published packages.** Everything ships as copyable source. If you're about to `npm publish`, stop.
- **sapphire-ui never imports from this repo** and this repo never imports sapphire via npm for product UI — UI components are **vendored** from sapphire's registry (`shadcn add` / copy). Contract-aware UI blocks (DataTable wired to pagination schema, AppError form mapper) live HERE in `skeleton/apps/web`; styled primitives live in sapphire.
- **No product IP ever**: no private licensing/crypto/control-plane code, no client domain logic, no secrets. This repo is public.
- **Zero outward references** in files, commit messages and branch names: never name a consumer, client, private repo or local path (`~/Projects/...`), and never write where an idea came from. A consumer's report lives on its side; state the lesson here as this repo's own.
- **Contracts import only zod.** Adapter idioms must not leak into `packages/contract`.
- **Bun only** (never npm/npx/yarn). Biome for lint+format.
- **Public stance** (README): personal stack — no support, no roadmap, no semver; breaking changes without notice. Git tags as snapshots.

## Architecture constraints (ADRs — binding, read before building)

- **`docs/adr/0001`** — constraint mechanism: types + codegen + CI, **never inheritance/base classes** (they'd reintroduce versioned coupling). Contains the allowed-imports table = the dep-cruiser ruleset. Every convention must be executable (compile error / CI failure / generated default).
- **`docs/adr/0002`** — pattern vocabulary: seams (interface + adapters) and data (unions + exhaustive switch), no class taxonomies. Singleton only as consts at composition roots; events bounded to domain facts, never in-request control flow.
- **`docs/adr/0003`** — DI = two-level ctx (app deps at `main.ts`, request ctx in one middleware; inject I/O, import purity) · no max-lines rules, one-concern-per-file · DDD strategic-only, one layer vocabulary (`contract/core/db/apps`) · **modular monolith with multiple entrypoints** (api/worker/cron mains over shared packages; split services only on demonstrated need) · packages only at 2+ consumers (skeleton ships exactly 3) · per-product monorepo, never umbrella.
- **`docs/adr/0004`** — API design: REST for nouns + RPC action posts for verbs (actions map 1:1 to MCP tools) · bare objects for single resources, `{data, meta}` for lists only, `{error:{code,message,details}}` errors · prefixed ULIDs, ISO-8601 UTC, minor-unit money · no versioning (additive-only evolution) · **mandatory `.describe()` + no `z.any()` in contracts, CI-enforced** · tool outputs are summaries, not dumps. Encoded as contract helpers (`resource()`, `action()`, `listResponse()`, `id()`) — authoring with helpers IS compliance.

- **`docs/adr/0005`** — platform baseline (day-1 bake-ins): zod-validated env fail-fast + generated `.env.example` · ctx-injected structured logger + request-id everywhere · `/health` + graceful shutdown · testing pyramid (contract tests via `app.request()` + in-memory adapters as workhorse; core-only unit tests; one Playwright smoke; zod-derived test factories) · DB conventions (prefixed ULID pk, createdAt/updatedAt, **no soft delete by default**) · deploy recipes (Bun+systemd default, Docker, Workers) + one GH Actions workflow · **scaffold ships a CLAUDE.md template** · explicit no-list (feature flags, analytics, backup, docs portal — with triggers).
- **`docs/adr/0006`** — seam interfaces, contract now / impl on first pull: storage (presigned direct upload), notifier (one seam for email+Telegram+Lark), realtime (SSE default, envelope types, Query-invalidation over payload-as-state), HTTP caching (`no-store` default, helper for cacheable reads), tenant lifecycle (new-tenant script, status, audited impersonation).
- **`docs/adr/0007`** — i18n plumbing day 1 (translations deferred): typed compile-time message catalog (Spike C: Paraglide vs i18next), all template UI strings through `t()`, `Intl` formatting with wire staying canonical, locale in ctx (user→tenant→en). **Amends ADR-0004:** `error.message` = English debug; UIs render from `code`+`details` via catalog. `.describe()` and `ToolResult.summary` stay English (agent-facing).

- **`docs/adr/0008`** — AuthZ: **contract-derived permission matrix** (`resource:action` ids generated from `resource()`/`action()`, never hand-authored) · roles as tenant-scoped data with seeded defaults · membership scope constraints (branch-level, enforced in `withScope`) · owner predicate · **one enforcement point at the command door** (`ctx.authz.assert`) — MCP tools and REST hit the same check; `tools/list` filtered by `can()` · permission=may, autonomy=how autonomously (orthogonal) · **no field masking — explicit contract variants instead** · ERPNext DocPerm/User-Permission/Role import mapping verified (importer lives in connector module).
- **`docs/adr/0009`** — scalar vocabulary in `packages/contract/scalars.ts`: CurrencyCode, ExchangeRate (+ multi-currency rule: never store converted amounts without rate+date), Quantity+UoM, rates as integer basis points, TaxCode, DateOnly≠DateTime, Timezone (tenant setting + day-boundary rule), **DocumentNumber + per-tenant gapless-option sequences**, Phone E.164, Email normalized, structured Address, FileRef, AuditStamp, enum casing (`lowercase_snake` domain / SCREAMING errors), opt-in `withVersion()`. **Document lifecycle: draft→posted→cancelled; posted is immutable, corrections are reversals** (transitions are `action()`s → permissions + MCP tools free). **Country modules** (`domain ⊥ country`): `country-my` = states/postcode, TIN validation, SSM/SST, MSIC, MyInvois UBL 2.1 + PKCS#7 e-invoice lifecycle.
- **`docs/adr/0014`** — outbox drain concurrency: the drain **claims its batch in one atomic UPDATE holding a lease** (`claimed_by` + `lease_expires_at`), so concurrent drainers are safe — the loser gets an empty batch. Rejected claim-by-`published=true` (flips at-least-once→at-most-once, drops poison isolation) and an in-process mutex (works in dev, silently fails on a 2nd instance). At-least-once + per-event poison isolation both preserved; `leaseMs` must exceed the slowest `publish()`; each claim carries its own expiry so mismatched `leaseMs` can't steal live batches. Drain from a **worker** entrypoint, never per-request.
- **`docs/adr/0015`** — the drain is an **algorithm over a store, not a table**: `drainOutbox(store, publish, opts)` holds claim/order/publish/mark/release and contains no SQL; `OutboxStore` (`append`/`claimBatch`/`markPublished`/`releaseClaim`) holds persistence. Two shipped stores share one implementation and therefore **one copy of the ADR-0014 lease**: `pgOutboxStore` (staging table, `payload text`) and `journalStore` (the log **is** the outbox, `payload jsonb`, for event-sourced consumers). Rejected parameterising the drain over table/columns (identifier interpolation; still delivers neither RLS nor jsonb) and a separate journal module (two copies of the lease). A consumer with RLS/uuid/Drizzle **writes a store, never forks the drain** — that path is the module's answer to "your persistence doesn't fit mine", and the README says so on line one.
- **`docs/adr/0010`** — logs ≠ audit ≠ events. Audit: append-only table **written at the command door** (covers REST + MCP + agents; autonomy level recorded), entity Activity-feed UI convention, ~100 lines not a lib. Tracing: W3C traceparent propagation (incl. queue jobs), request span, trace ids in log lines, **OTel API as the seam** with OTLP-via-env exporter (console default, Workers shim). Metrics: RED per route class free from middleware + `ctx.meter` domain counters + optional `/metrics` per deploy recipe.

## Current state

Skeleton (`apps/{api,web}`, `packages/{contract,core,db}`) plus five modules: `money`, `queue`, `events`, `agentic`, `export`. `modules/ledger` stays out until a second consumer wants double-entry. Open work is `TASKS.md`.

**Gates.** `skeleton`'s `bun run ci` = format:check · lint · typecheck · boundaries · contracts · skill-refs · tests; the shipped workflow runs `bun run ci`, never a restatement of it. Every module `typecheck` also checks `tests/` via `tsconfig.test.json`. `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` are on everywhere, so a strict consumer never patches a module. `modules/` extends skeleton's Biome config, because skeleton's `ci` grades vendored modules in the consumer.

**Acceptance.** `bun run acceptance` (from `skeleton/`) = fresh-scaffold gate + Playwright smoke + `fresh-clone-check` (pristine consumer → install → ci → `add.ts` → module test → ci again with the module vendored) + `verify-all` (per module, incl. `modules/` format + lint). It vendors `--ref HEAD`, so **commit before running it**. This repo has no workflow of its own: `fresh-clone-check` and `verify-all` gate nothing unless run locally. Run acceptance before merging.

**Vendoring.** `scripts/add.ts` extracts `git archive <ref>:modules/<name>` (never the working tree), writes `.vendor.json` (sha + per-file hashes) and refuses a dirty source, a dirty target, a target diverged from its recorded hashes, or an unprovenanced copy (`--force`, `--ref` override). It splices `workspaces` in place rather than rewriting `package.json`. Consumer guidance: `docs/VENDORING.md`.

**Traps.**
- `bun test` runs a package's files in one process: a leaked PGlite handle or a pending timer shows up as exit 99 with every test passing, or as another file's memory peak.
- A slow integration test sets its own timeout; no blanket `--timeout` flag, so `bun test` and `bun run test` agree.
- Run Biome through the pinned binary (`bun run lint`); `bunx biome` in `modules/` resolves a name-squatted 0.3.3.
- Bun, TypeScript and Biome are pinned exactly (`.bun-version`, `packageManager`, `bunfig.toml` `install.exact`); every dependency is exact. After moving TypeScript, run `depcruise --info`: a dependency-cruiser that doesn't list the installed TypeScript cruises zero `.ts` files and `boundary-check` passes vacuously.
- `typecheck` chains with `&&`: one package's errors hide the next package's.
- An ORDER BY on `created_at` alone ties for rows written together; end it on the id.

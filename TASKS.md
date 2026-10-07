# kongmy-stack — Task List

> Working checklist for build threads. Context: `CLAUDE.md` (rules) + `PLAN.md` (plan + reasoning) + **`EXECUTION.md` (parallel thread briefs T1–T8 with file ownership — start there)**. Check items off here; record decisions as ADRs in `docs/adr/`.
> Thread mapping: Phase 1a → T1 · repo scaffolding/CI/deploy/CLAUDE-template/add.ts → T2 · contract+helpers+CI-checks → T3 · core/db/authz-tables/audit-table/sequences → T4 · api app/authz-enforcement/audit-write/otel/client-gen → T5 · web app/seams/i18n → T6 · modules/money → T7 · acceptance → T8.

## Phase 1a — Spikes (do first)

- [x] **Spike A: pg-boss on PGlite** — DONE (ADR-0012): pg-boss runs on PGlite via first-party `fromPglite()`; SQL-fallback plan dead. Hardened by a 3-lane conformance suite (PGlite mem/file + Postgres 16, 6 assertions incl. dead-letter + process-kill restart, all green) → seeds `modules/queue` contract tests. See `docs/spikes/queue-pgboss.md`.
- [x] **Spike B: `@hono/zod-openapi` × zod v4** — DONE (ADR-0011): `@hono/zod-openapi` picked; zod v4 proven on 3 routes; contracts stay pure, `.openapi()` wrapping confined to adapter layer. `hono-openapi` rejected (spec generation undocumented). See `docs/spikes/openapi-adapter.md`.
- [x] **Spike C (small): message catalog lib** — DONE (ADR-0013): Paraglide JS; compile-time key safety + 2.2 KB runtime; validated in a real Vite+React+TanStack app w/ live en→ms→zh switching (5/5 tests). T6 wiring reference: `spikes/c-i18n-catalog/app/`. See `docs/spikes/i18n-paraglide.md`.

## Phase 1b — Skeleton: backend (DONE — Waves 1+2 merged)

**Evidence:** `bun install && bun run ci` green from clean install; 29 tests (16 db + 13 api); seam 1 (client gen) reproducible; contract pure (zod only); 422/401/403 envelopes proven; audit write at command door; permission derivation live; scalars frozen; `modules/money` passing.

- [x] Repo scaffolding: bun workspaces, `biome.json`, `tsconfig.base.json`, `.dependency-cruiser.cjs` (routes→services→repos, contract imports zod only), CI (`bun run ci`), BSD-3 LICENSE, public-stance README
- [x] `packages/contract`: pagination schema (limit/offset/sort/filter frozen), error codes enum, Invoice example schemas
- [x] Contract helpers (ADR-0004): `resource()`, `action()` (RPC route + MCP tool), `listResponse()`, `paginationQuery`, `id('prefix')` branded ULID
- [x] Type-level constraints (ADR-0001): `defineContract()`, `Service<Ctx, In, Out>`, zod validation + type safety per route
- [x] CI checks (ADR-0004): no-`z.any()` in contracts — wired into `bun run ci`
- [x] Error model: `AppError` subclasses + envelope + single `errorHandler` + HTTP map (22/401/403/404 proven)
- [x] `packages/db`: drizzle, `withScope(org, branch)` tenancy, adapter seam (postgres | pglite), Invoice schema + repos
- [x] `apps/api`: Hono app factory (pure, injectable, testable via `app.request()`), OpenAPI wiring, Invoice resource (routes → service → repo)
- [x] Client generation: OpenAPI → typed TS via `bun gen:client`; reproducibility verified (regen = empty diff)
- [x] `packages/core`: pure TS placeholder, KMP-variant seam documented
- [x] Platform baseline (ADR-0005): zod env schema, ctx logger + request-id, `/health` + graceful shutdown
- [x] DB conventions (ADR-0005): prefixed ULID pk, createdAt/updatedAt repo-layer, drizzle-kit migrate
- [x] Test harness (ADR-0005): `app.request()` contract tests, 13 api tests (validation, auth, auditability)
- [x] Seam interfaces (ADR-0006): realtime SSE helper, notifier seam (email/telegram/lark), tenant lifecycle
- [x] Deploy recipes (ADR-0005): systemd, Dockerfile, GH Actions `bun run ci`
- [x] CLAUDE.md template (ADR-0005): stack rules pre-filled
- [x] AuthZ (ADR-0008): `roles`/`memberships` + seeded defaults, permission derivation in `resource()`/`action()`, `ctx.authz.assert()` at command door, 403 tests passing
- [x] Scalars (ADR-0009): contract/scalars.ts frozen (id, currency, quantity, tax, phone, email, address), document lifecycle (draft→posted→cancelled)
- [x] Audit + OTel (ADR-0010): audit_log table + command-door write (REST + MCP), traceparent + request spans + trace ids in logs
- [x] ADRs seeded: 0001, 0002, 0003 (constraints, patterns, DI), 0011–0013 (queue, openapi, i18n)

## Phase 1c — Skeleton: frontend (`apps/web`) (DONE — Wave 3 merged)

**Evidence:** `bun install && bun run ci` 52 tests (23 web) from clean install; all 8 seams live; Playwright smoke green; live CRUD in browser (create/list/edit/delete, 422→field, 401, EN↔MS, tenancy isolation); form state race (v4 hang) fixed.

- [x] Vite + React + TanStack Router (file-based) + Query; providers wired
- [x] Vendor UI from sapphire registry (sapphire v3 live; true-CLI smoke green; interim shadcn fallback no longer needed)
- [x] Seam 1–2: generated client + per-resource `queryOptions` factories pattern
- [x] Seam 3: DataTable wired to contract pagination (TanStack Table; server-side pagination/sort/filter; state in URL params)
- [x] Seam 4: form pattern with `zodResolver(contract.X)` + FormField composition; `@hookform/resolvers@3` + zod-v4 race fixed
- [x] i18n plumbing (ADR-0007): Paraglide catalog, locale in ctx (user→tenant→en), `Intl` formatters, error code→message; ALL worked-example strings through `t()`; EN↔MS proven live
- [x] Seam 5: route search-param validation from contract query schemas (shareable URLs are valid API queries)
- [x] Seam 6: ApiError → `form.setError` / toast mapping utility
- [x] Seam 7: auth — BetterAuth + cookie-only (mock provider unreachable outside NODE_ENV=test), session hook + `beforeLoad` guards, Keycloak variant documented
- [x] Worked `features/invoices/` slice: list (DataTable) + create/edit (form) + delete (confirm), end-to-end tested
- [x] `scripts/add.ts` module copier (workspace patch, `--into` support for consumer projects)

## Phase 1d — First consumption + acceptance (DONE — Wave 4 passed)

**Evidence:** Fresh-scaffold test passed (2026-07-14). Skeleton copied to temp dir → `bun install` → `bun run ci` (52 tests) all green in seconds, zero platform code written. Live run: API + web both up, CRUD driven end-to-end through real proxy (201 prefixed ULID, `{data,meta}` shape, field errors, auth, i18n).

- [x] Scaffold proof: clone → install → CI green → add module → verify. Seam 8 end-to-end proven (`scripts/fresh-clone-check.ts`).
- [x] Module add.ts: `bun scripts/add.ts <name> --into <path>`, points to repo modules, patches consumer's workspace, merges deps
- [x] README.md refreshed: what works (Phase 1), quick start, design principles, no-support stance, BSD-3
- [x] CLAUDE.md status updated: Phase 1 complete, Waves A–C merged, Wave D (T8) passed
- [x] Acceptance documentation: `skeleton/docs/guides/scaffolding.md` (clone path, seam 8, gotchas, troubleshooting)
- [x] Consumer scaffolding from skeleton (signal: GO as of 2026-07-14)
- [ ] Feedback loop: friction found in consumers → fix in skeleton while both are young

## Pull list from the first consumer (the feedback loop above; do before Phase 2+)

Source: `a private consumer` at `63cecc5`, a private consumer; paths below are relative to it. Its
`handoff.md` (Deferred) holds the short form and `docs/backlog.md` the later state: re-check both before pulling,
because that repo was still changing `packages/core` and `packages/contract` when this was written. Guides to read
first: `docs/guides/{database,money,errors,contract,myinvois,lhdn-values}.md`, `docs/coding/principles.md`,
`docs/adr/0001` to `0008`.

Pull by group, in this order. After each group `bun install && bun run ci` must be green from a clean checkout and
every gate must say what it checked. Port a gate with its tests, never alone. A bug found while pulling gets its own
commit, test first.

### 1. Toolchain
- [ ] **Pin everything.** Bun (`.bun-version`, `packageManager`, CI `bun-version-file`) and every dev tool exactly.
  TypeScript 6.0.3: `baseUrl` is deprecated there, and TypeScript 7 has no classic compiler API, so dependency-cruiser,
  knip and the quality tools read nothing under it (the boundary gate fails on that). Biome 2 with the rule set in
  `biome.jsonc` (`--error-on-warnings`, no `any`, no `!`, no `enum`, no nested ternary, nursery `noUnsafeTypeAssertion`).
  Run repo tools through `bun run`, never `bunx <name>`.
- [ ] **`tsconfig.base.json` strict set**: `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`,
  `erasableSyntaxOnly`, `verbatimModuleSyntax`, `noUncheckedSideEffectImports`. Typecheck every `.ts` and `.tsx`,
  tests included. Style: single quotes, semicolons, `.ts` import extensions.

### 2. Gates (each with a test that plants a violation, a clean case, and a case with nothing to check that fails)
- [ ] **Comment gate** (`tooling/gates/comments.ts`, `.claude/hooks/check-edit.sh`, `.claude/settings.json`): no comment
  outside five fixed forms: `// vendor: <https link> <fact>`, `// ADR-NNNN`, `// biome-ignore <rule>: <reason>`,
  `// @ts-expect-error <issue link>`, an SPDX header. Comments are read from the syntax tree, so strings, templates,
  regexes and JSX text are code. Strip the modules and the skeleton to match.
- [ ] **Size gate** (`tooling/quality-metrics/`, `AI-CODE-QUALITY.md`): cognitive complexity, function length, file
  length, nesting; code lines only; tests exempt from length; no per-line suppression. Re-measure the limits on this
  repo's own code.
- [ ] **Unused-code gate**: knip. A package barrel is exempt from the export check, so review that surface by hand.
- [ ] **Docs, ADR and skill gates** (`tooling/gates/{docs,adr-citations,skill-refs}.ts`): docs state the current
  position (no dated line, no history phrasing, an ADR under 1,000 words); a bare `ADR-NNNN` must resolve and a stack
  decision is `stack ADR-NNNN` with a row in a ledger; a skill file cites only paths that exist in a fresh checkout,
  never a generated one such as the coverage report.
- [ ] **Boundary gate** (`tooling/gates/boundaries.ts`, `.dependency-cruiser.cjs`, `tooling/gates/boundaries.test.ts`):
  fails when a tracked file was not read; one fixture per rule; add `no-circular`; `contract-only-zod` must match bun's
  isolated install (`node_modules/.bun/zod@…`) and skip tests. Prove with a fixture that no cruiser option
  (`includeOnly`, `exclude`) hides `node_modules` edges.
- [ ] **Contracts check** (`tooling/gates/contracts.ts`): every field of a zod object schema has `.describe()`; no
  `z.any()`, `z.unknown()` or argument-less `z.custom()`; zod subpaths (`zod/v4`, `zod/mini`) are read too.
- [ ] **Coverage gate** (`tooling/gates/coverage.ts`; the `test` script writes `coverage/lcov.info`): every tracked
  source file counts, a file no test loads counts at 0%, 95% of lines and functions per package; a file of only types
  and re-exports counts for nothing; a report older than the code fails.
- [ ] **Skills and rules**: `.claude/skills/{coding-principles,review-code,refactor-code,gate,add-rule}` and
  `docs/coding/principles.md`, where every rule names its gate and its state (built, partly built, to build).

### 3. Real-Postgres test lane (replaces the PGlite lane wherever RLS, roles or concurrency are involved)
- [ ] **Compose, env and CI**: `docker-compose.yaml` `db` service (postgres:16 with a healthcheck), `.env.test` with
  `TEST_DATABASE_URL` (an admin URL), `bunfig.toml` preload, a `postgres:16` service in CI.
- [ ] **Harness** (`packages/db/test/`): the preload fails every file when the URL is unset and names it, builds a
  template database once per run with every migration applied, and drops it after the last file. `useDatabase()` gives
  each test file a database cloned from it, with `owner`, `app` (the role the app really uses) and `connect(role)` for
  two connections at once. Teardown is a plain `DROP DATABASE`, so a connection a file leaves open fails that file.
  Runs spawned from a test prove the unset-URL and leaked-connection behaviours.
- [ ] **Traps to keep in the guide** (`docs/guides/database.md`): `bun test` runs every file in one process, so set the
  environment once in the preload; `CREATE DATABASE … TEMPLATE` fails while the template has a connection; connect as
  the app role, never the owner or a superuser, or every RLS test passes for the wrong reason; a slow database test sets
  its own timeout, with no blanket `--timeout`.

### 4. Database package (`skeleton/packages/db`)
- [ ] **Executor seam** (`packages/db/src/{executor,postgres}.ts`): `Queryable`, `Transaction` (`inTransaction: true`),
  `RawExecutor` whose `transaction` is required; a postgres.js adapter with no casts (`unsafe` for parameters,
  `.simple()` for scripts, `begin` for transactions, a `{ value }` wrapper so an array result is not read as pipelined
  queries).
- [ ] **Migration runner** (`migrate.ts`, `migrate.test.ts`): one transaction per file together with its ledger row;
  checksums make an applied file immutable; a database ahead of the build refuses to migrate, with no override; the
  runner takes no lock, so document that it runs from one place at a time.
- [ ] **App role and tenancy**: the first migration creates the app role `NOLOGIN` and the deployment gives it a
  password; the app connects as it, and it owns no table and has no `BYPASSRLS`. `tenantScoped(db, organizationId)` runs
  every statement and script in a transaction that first calls `set_config('app.current_org', …, true)`: per
  statement, not per request. It replaces `withScope`. Every business table gets least-privilege grants, `ENABLE` and
  `FORCE ROW LEVEL SECURITY`, and a `<table>_tenant_isolation` policy with `USING` and `WITH CHECK`; `rls.test.ts`
  fails on a table that is neither protected nor allowlisted, and a non-superuser owner is shown to be held to the
  policy.
- [ ] **Gapless numbers** (`sequences.ts`): `allocateSequenceNumber(tx: Transaction, { organizationId, series,
  fiscalYear })` takes a `Transaction`, so a call outside one does not compile; the row is zod-parsed; tests run three
  connections allocating at once with failures mixed in, and a failed document gives its number back. The template's
  helper was proven on one PGlite connection only.
- [ ] **`/health`** reports the commit of the running build and does not report ok when it cannot reach its
  dependencies (the template always reports ok and carries no commit).

### 5. Money module (`modules/money`; consumer `packages/core/src/money/`)
- [ ] **Zero and range**: `Money` normalises `-0` to `0` (a credit-note line at 0% printed `-RM 0.00` and, used as a
  weight, made allocation throw) and refuses integers beyond ±(2^53 − 1).
- [ ] **Exact allocation**: a share is `|total| × weight ÷ sum` kept as a whole quotient and an exact remainder; the
  leftover units go to the largest remainders, ties to the earliest part; a BigInt-oracle property test pins it.
  decimal.js's default 20 digits gave `[2, 1]` for 3 over weights `[5, 1]` where the documented tie rule gives `[3, 0]`;
  arithmetic runs on `Decimal.clone({ precision: 60 })`.
- [ ] **One currency declaration**: `Money.currency` is the contract's `currencyCode` union and the wire shape
  `{ amount, currency }` is the contract's `moneyWire`; a bare amount is not money.
- [ ] **Delete**: `allocateByWeights` (an alias), `httpStatusFromError` (an alias), `moneyResponse` (its JSON is
  `{ minor }`, not the wire shape), and core's own `ErrorEnvelope` (nothing but tests used it).

### 6. Contract package (`skeleton/packages/contract`)
- [ ] **Scalars and pagination**: `dateOnly` is `z.iso.date()` (the regex accepted `2026-02-30`); `paginationQuery`
  coerces `limit` and `offset` from URL text and restricts `sort` to `field:asc|desc`.
- [ ] **Delete `partialPreserving`**: with zod 4.6.5 `z.toJSONSchema` keeps a partial schema's descriptions; only a direct
  `.description` read sees `undefined`.
- [ ] **`resource()` and `action()`** keep their schemas as types instead of erasing them to `unknown`, read or delete
  `summary` and `autonomy`, and do not name a route by adding an `s` (`batch` gives `/batchs`).
- [ ] **One error model**: validation errors have one status and one shape (contract and core disagree: 400 with an
  array against 422 with a record); `AppError.code` is typed as the contract's `ErrorCode`; the envelope carries `ok`.
- [ ] **Effects, not categories**: a tool declares `read`, `write` or `irreversible` plus whether it reaches an outside
  system, and its MCP annotations are derived from that (consumer `docs/adr/0005`); this replaces the template's three
  effect vocabularies and its missing annotations.

### 7. MyInvois (`modules/country-my`, Phase 2+ below)
- [ ] **Pull `packages/country-my`** and `packages/contract/src/{malaysia,msic,my}.ts` with `msic-codes.json` as the
  module, in place of the private sources listed there. It is split into `mapping/`, `client/`, `signing/`, `stored/`
  and `ubl/`, pinned by its tests and by old-versus-new comparisons. Every LHDN fact is a `// vendor:` line whose page
  says it, or sits in `docs/guides/myinvois.md` marked unverified.
- [ ] **Take its open list with it** (consumer `docs/backlog.md`, "review findings still open in `country-my`", and the
  guide's "Known gaps"): intermediary login with `onbehalfof` in place of a per-business secret, the production lock,
  `ItemPriceExtension`, rule CV317, the bare LHDN literals.
- [ ] **Signing material in tests** is generated at test time with `openssl`; never commit a key or a certificate.

### 8. Template documents
- [ ] **Slim `CLAUDE.md` and `CLAUDE.md.template`** to the current position; the template cites files and commands a
  clone lacks. Deleting `EXECUTION.md`, a history log, is Kong My's call.
- [ ] **Ledger of decisions**: update the stack ADR rows that change (stack ADR-0005 test lane, stack ADR-0012 PGlite
  lane, stack ADR-0004 envelope) and write ADRs for the new decisions: the real-Postgres lane; no comments, with every
  rule shipping its gate; the app role with forced RLS; effect-derived annotations.

## Phase 2+ (pull-driven — do NOT build ahead of a consumer)

- [ ] `scripts/gen.ts feature <x>` generator (ADR-0001): emits contract stub + service + routes + queries.ts + form + columns + route file from a resource definition — the `rails g scaffold` equivalent; generated code is vendored and editable
- [ ] `modules/money` (Money/Weight VOs generalized from private consumer references; decimal.js internal, integer minor units on wire; fast-check tests)
- [ ] `modules/queue` (interface + pg-boss impl + PGlite lane per Spike A + scheduler)
- [x] `modules/events` (envelope + HLC + outbox + in-proc bus, from private consumer references) — Wave E: 47 tests incl. cross-process SIGKILL crash-recovery on file-backed PGlite, per-event mark (poison isolation), payload round-trip
- [x] `modules/agentic` (registry.execute(), zod-derived tool schemas, autonomy gate, /mcp) — Wave E: 15 tests; MCP transport threads autonomy from caller ctx (default suggest), denials audited at the door
- [ ] `modules/connector` (canonical model + real/fake gateways + sync jobs + verify scripts, from private middleware reference; includes ERPNext permission importer per ADR-0008 when a project syncs with ERPNext)
- [ ] `modules/ledger` — **decided 2026-07-16: deferred until a second consumer wants double-entry** (ADR-0009 lifecycle + accounting core): account tree (code, ASSET/LIABILITY/EQUITY/REVENUE/EXPENSE, parent), balanced JournalEntry/JournalLine, auto-GL-post pattern from documents, FiscalYear + period close, payment application against invoices, trial balance/P&L/BS queries, optional `dimensions` (cost center/project) on lines. Verify-invariant scripts: Σdebits=Σcredits per entry + per period, aging consistency. References: private accounting reference, ERPNext accounts doctypes
- [ ] `modules/country-my` (ADR-0009): states/postcode, TIN validation, SSM/SST ids, MSIC codes, SST tax types, MyInvois e-invoice (UBL 2.1 v1.1 mapper + PKCS#7 signing + OAuth2 + submit/poll/cancel; sandbox+prod). Sources: private accounting/einvoice modules and consumer packages
- [ ] Kotlin client pipeline (OpenAPI → KMP)
- [ ] `registry/` shadcn-format manifests for modules
- [ ] GitHub repo public + `bun create` flow verified from a clean machine

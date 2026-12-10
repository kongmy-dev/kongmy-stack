# kongmy-stack — Task List

> Open work only. Rules: `CLAUDE.md`; decisions: `docs/adr/`. Phase 1 (spikes, skeleton, web seams, scaffold proof, four modules) is done and lives in git history.

## Pull list from consumers (do before Phase 2+)

Source: a private consumer's handoff and backlog; paths below are relative to that repo. Re-check its current state
before pulling: it was still changing `packages/core` and `packages/contract` when this list was written.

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
  clone lacks (it cites `docs/adr/`, which `skeleton/` does not ship).
- [ ] **Ledger of decisions**: update the stack ADR rows that change (stack ADR-0005 test lane, stack ADR-0012 PGlite
  lane, stack ADR-0004 envelope) and write ADRs for the new decisions: the real-Postgres lane; no comments, with every
  rule shipping its gate; the app role with forced RLS; effect-derived annotations.

### 9. From two more consumers' reports (verify each against this repo before acting)
- [ ] **Correct group 4's app-role step**: roles are cluster-global and a migration ledger is per database, so a
  role created by a run-once migration is lost by a dump/restore into a fresh cluster, misses grants on schemas that
  appear later (pg-boss creates `pgboss` at worker boot) and fights `REVOKE ALL → GRANT` under checksummed files.
  Converge roles and grants in an idempotent step every deploy runs, recording each run.
- [ ] **`add.ts` cannot be re-run on a renamed copy**: consumers rename modules to their own scope and pin deps, so a
  re-pull replaces the folder and destroys that. Either rewrite name/imports/manifest to a `--scope`, or document
  the re-pull as a diff-and-hand-port in `docs/VENDORING.md`.
- [ ] **`./x.js` sibling imports** in modules break bundlers that do not map `.js` to `.ts`; consumers strip them.
  Move modules to `.ts` extensions with the toolchain item in group 1.
- [ ] **Vendor on a named importer, delete with the last one**: a consumer deleted `money`, `events` and `agentic`
  with zero import sites six weeks after vendoring them. Say this in `docs/VENDORING.md`; it is evidence against
  pulling a module before a file waits to import it.
- [ ] **External-boundary parse fails loud on a whole response**: a schema that defaults a missing list to `[]`
  turns a shape change into a green run that read nothing. Throw when a body has no list or no row of a page parses;
  drop and log a single odd row. Ship it with the `connector` module.
- [ ] **A read-only port needs a gate**: `implements` is a floor, so an adapter can grow a write and still typecheck.
  The `connector` module ships a test that reads adapter source and fails on non-read verbs.
- [ ] **Pick one copy of the size and comment gates**: two consumers grew diverging `tooling/quality-metrics`;
  diff them and pull the newer with group 2. Both independently pinned TypeScript 6 for the AST API.
- [ ] **Test isolation**: one transaction rolled back per test is the fast default; a concurrency test needs real
  separate connections (group 3's cloned database), and rows from one transaction share `now()`.

## Phase 2+ (pull-driven — do NOT build ahead of a consumer)

- [ ] `scripts/gen.ts feature <x>` generator (ADR-0001): emits contract stub + service + routes + queries.ts + form + columns + route file from a resource definition — the `rails g scaffold` equivalent; generated code is vendored and editable
- [x] `modules/events` (envelope + HLC + outbox + in-proc bus, from private consumer references) — Wave E: 47 tests incl. cross-process SIGKILL crash-recovery on file-backed PGlite, per-event mark (poison isolation), payload round-trip
- [x] `modules/agentic` (registry.execute(), zod-derived tool schemas, autonomy gate, /mcp) — Wave E: 15 tests; MCP transport threads autonomy from caller ctx (default suggest), denials audited at the door
- [ ] `modules/connector` (canonical model + real/fake gateways + sync jobs + verify scripts, from private middleware reference; includes ERPNext permission importer per ADR-0008 when a project syncs with ERPNext)
- [ ] `modules/ledger` — **decided 2026-07-16: deferred until a second consumer wants double-entry** (ADR-0009 lifecycle + accounting core): account tree (code, ASSET/LIABILITY/EQUITY/REVENUE/EXPENSE, parent), balanced JournalEntry/JournalLine, auto-GL-post pattern from documents, FiscalYear + period close, payment application against invoices, trial balance/P&L/BS queries, optional `dimensions` (cost center/project) on lines. Verify-invariant scripts: Σdebits=Σcredits per entry + per period, aging consistency. References: private accounting reference, ERPNext accounts doctypes
- [ ] `modules/country-my` (ADR-0009): states/postcode, TIN validation, SSM/SST ids, MSIC codes, SST tax types, MyInvois e-invoice (UBL 2.1 v1.1 mapper + PKCS#7 signing + OAuth2 + submit/poll/cancel; sandbox+prod). Sources: private accounting/einvoice modules and consumer packages
- [ ] Kotlin client pipeline (OpenAPI → KMP)
- [ ] `registry/` shadcn-format manifests for modules
- [ ] GitHub repo public + `bun create` flow verified from a clean machine

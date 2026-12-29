# Test Database Identity and Migration History

## Implemented

- Backend startup and database utilities load local environment variables through `dotenv/config`. Test-mode pools select only `TEST_DATABASE_URL`; they never fall back to `DATABASE_URL`.
- The test-target verifier now connects only to `TEST_DATABASE_URL` and `TEST_DATABASE_ADMIN_URL`. It does not open a production connection. It compares PostgreSQL's authoritative `neon.project_id` and `neon.branch_id` settings with values obtained from the Neon console and rejects a configured production-branch collision.
- The runtime test role must report both `rolsuper = false` and `rolbypassrls = false`. SSL URLs must use `sslmode=verify-full`; the shared PostgreSQL connection helper also enforces certificate verification.
- All numbered migrations are loaded in numeric order and checksummed from their exact source bytes. A session advisory lock serializes runners. Each migration and its ledger insert run in the same transaction.
- The migration runner requires an existing, non-empty, verified ledger. It refuses missing or empty ledgers, history gaps, unknown versions, filename mismatches, duplicate entries, and changed checksums. It never creates or repairs a ledger automatically.
- Existing `apply-*` helpers delegate to the central runner, so they cannot execute an individual migration outside the ledger and ordering checks.
- `.env` and other local `.env.*` files remain ignored by Git; `.env.example` is explicitly allowed so placeholders can be versioned.

## Environment configuration

Set these in the backend's ignored `.env` file or the deployment secret manager. Obtain identifiers from the Neon console; do not infer them from branch names:

```dotenv
TEST_DATABASE_URL=
TEST_DATABASE_ADMIN_URL=
TEST_NEON_BRANCH_ID=
NEON_PROJECT_ID=
PRODUCTION_NEON_BRANCH_ID=
DATABASE_SSL=true
```

`TEST_DATABASE_URL` must use the restricted runtime role. `TEST_DATABASE_ADMIN_URL` is for the same test project, branch, and database, but uses the separately provisioned administrative role. Neither URL may point to production. No real values belong in `.env.example`.

Run `npm run test:verify-target` from `NEXORA-Backend` after all values are configured. It checks local target collisions first, then connects only to the two test URLs and compares their PostgreSQL-reported Neon project, branch, and database identity. It also verifies the test runtime role and TLS mode. The verifier prints only pass/fail labels, not URLs, usernames, passwords, or identifiers. `npm run test:integration` invokes this gate before database tests. Do not run it until the gate passes and test writes are approved.

The current local configuration is still blocked: `TEST_DATABASE_ADMIN_URL`, `TEST_NEON_BRANCH_ID`, `NEON_PROJECT_ID`, and `PRODUCTION_NEON_BRANCH_ID` are absent. No Neon API key is configured or used; the verifier uses PostgreSQL-reported Neon settings from the test endpoints and compares them with operator-provided expected IDs from the Neon console. No test-target identity has been verified.

## Migration runner

`npm run migrate` uses `DATABASE_URL` only after `NEXORA_DATABASE_TARGET` is explicitly set to `development` or `production`. Production writes additionally require the existing `NEXORA_ALLOW_PRODUCTION_WRITE=I_UNDERSTAND_PRODUCTION` approval. The runner does not select a test URL and refuses `NODE_ENV=test`.

The ordered numbered migration set is `006` through `018`. The unnumbered `PHASE_1_3_TEST_ONLY_ERP_RLS.sql` is not included in the production migration list. Existing migrations are not renamed or edited. Migration `014` contains its own outer `BEGIN`/`COMMIT`; the runner removes only that outer wrapper when executing it inside the runner-owned transaction. Its checksum remains over the untouched file contents.

The ledger is `public.nexora_migration_history`, with version, filename, SHA-256 checksum, applied timestamp, and execution time. The ordinary runner does not create it. This is deliberate: an empty ledger on an existing database is not evidence that no migrations have run. The runner stops on a missing ledger, and also stops on an empty ledger rather than replaying historical migrations.

The `--only=<version>` option used by the legacy helper scripts is allowed only when that migration is the next unapplied version. It is a no-op for an already-recorded version and cannot skip earlier migrations.

## Baseline reconciliation

No migration history has been confirmed or written. The repository runner applies files `006`–`017`, but the checked-in migration set contains no authoritative base schema for earlier versions and the runner previously had no migration ledger. The local files therefore cannot establish which historical migrations ran on any database.

Before recording any baseline:

1. Positively identify the intended Neon project and branch. Do not use production as the test target.
2. Obtain trustworthy deployment or database-operations evidence for each migration actually executed. Do not infer execution from the current schema alone.
3. On an approved isolated branch, capture a read-only schema-only snapshot and compare it with the expected schema produced from the approved base schema plus the exact ordered migration files. Compare columns, types, defaults, constraints, indexes, policies, and relevant permission/catalog rows.
4. Review data-changing behavior separately. Migration `006_company_verification_codes.sql` adds verification fields, a status check, a unique hash index, and verification-code permissions. Their presence is not sufficient proof that migration `006` executed.
5. Review migration `012_active_companies_default.sql` separately: it changes the default company status **and updates existing `PENDING_REVIEW` rows to `ACTIVE`**. A matching default or a current count of active rows cannot prove whether that update ran. Require deployment evidence and an approved data-impact assessment.
6. Prepare an explicit, ordered list containing only evidenced migrations, their current file checksums, and supported applied timestamps. Do not invent timestamps or execution durations; unknown execution durations may remain `NULL`.
7. Have the database owner review and separately approve the exact ledger bootstrap. If evidence or schema comparison is inconclusive, do not create or populate the ledger; keep migrations blocked.

The migration runner intentionally has no automatic baseline or repair command. The ledger DDL is available in `scripts/migrationHistory.mjs` for a separately approved reconciliation. Creating or populating it is a database write and was not done as part of this task.

## Files changed

- `scripts/verify-test-target-lib.mjs`, `scripts/verify-test-target.mjs`, and `scripts/verify-test-database.mjs`
- `scripts/migrationHistory.mjs` and `scripts/apply-migrations.mjs`
- `scripts/runRegisteredMigration.mjs` and the existing `scripts/apply-*.mjs` helpers
- `test/verifyTestTarget.test.js` and `test/migrationHistory.test.js`
- `.env.example` and `.gitignore`

## Still requires approval or external configuration

- Configure `TEST_DATABASE_ADMIN_URL`, `TEST_NEON_BRANCH_ID`, `NEON_PROJECT_ID`, and `PRODUCTION_NEON_BRANCH_ID` using the actual Neon console values.
- Verify the target and test-role privileges with the verifier.
- Supply authoritative migration execution evidence and perform the baseline comparison described above.
- Obtain explicit approval before creating/populating a migration ledger or running any database migration.

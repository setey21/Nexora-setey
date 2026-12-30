# NEXORA Backup Test Bad Port Fix Report

**Date:** 2026-12-30
**Scope:** Backup test fixture only
**Production database writes:** None

## Failing Test

- File: `NEXORA-Backend/test/companyBackups.test.js`
- Test: `creation resolves the recognized migration-era table name variants`
- Original HTTP request:
  `POST http://127.0.0.1:<ephemeral-port>/api/v1/company/backups`
- Original observed error:

```text
[TypeError [Error]: fetch failed]
cause: Error: bad port
```

The request was issued inside `withServer()` using the port returned by `server.address().port`.

## Investigation

The failing test was run independently and passed.

The complete backup test file was run independently and passed:

- 14 tests
- 0 failures

A direct Node loopback HTTP probe also passed:

```text
http://127.0.0.1:<ephemeral-port>/
200
```

The complete unit suite was also rerun before the fixture change and passed 154 tests with no failures. This showed that the original failure was intermittent and not an invalid backup route or production backup implementation.

No invalid backup URL or hardcoded production URL was found. The fixture used Node's ephemeral port allocation and a valid `127.0.0.1` URL.

The fragile part was the shared test server lifecycle:

- `app.listen(0)` allowed the server to select an unspecified interface.
- The listening address and port were not checked before use.
- Server startup listened only for `listening` and did not handle `error`.
- Server shutdown listened only for `close` and did not handle close errors.

This was the test-fixture weakness most likely to produce an ambiguous loopback address or startup race under combined suite execution. It was not a production backup defect.

## Fix Implemented

Updated `withServer()` in `NEXORA-Backend/test/companyBackups.test.js` to:

- Bind explicitly to `127.0.0.1`.
- Reject startup errors.
- Read and validate `server.address()`.
- Require an integer port greater than zero.
- Construct the test URL from the validated address.
- Reject server-close errors.

No production backup route, mock backup behavior, database logic, or assertions were changed.

## Files Changed

- `NEXORA-Backend/test/companyBackups.test.js`
- `BACKUP_TEST_BAD_PORT_FIX_REPORT.md`

## Verification Results

### Before Fixture Hardening

- Isolated failing test: passed.
- Complete backup test file: passed, 14/14.
- Complete unit suite: passed, 154/154.
- The failure was therefore intermittent and could not be reproduced consistently.

### After Fixture Hardening

- Backup test file: **14 passed, 0 failed**
- Cash Sales unit tests: **9 passed, 0 failed**
- Complete unit suite: **154 passed, 0 failed**
- Frontend production build: **Passed**

## Remaining Problems

- No database or migration work was performed.
- Test-database integration remains gated by the separately approved isolated test database.
- No remaining backup-test failure is present in the verified suite.

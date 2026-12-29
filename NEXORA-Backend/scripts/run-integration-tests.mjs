import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

process.env.NODE_ENV = 'test';
for (const verificationScript of [
  'scripts/verify-test-target.mjs',
  'scripts/verify-test-database.mjs'
]) {
  const verification = spawnSync(process.execPath, [verificationScript], {
    stdio: 'inherit',
    env: process.env,
    cwd: process.cwd()
  });
  if (verification.status !== 0) process.exit(verification.status ?? 1);
}

if (!existsSync('test/integration')) {
  console.error('No integration test directory is configured.');
  process.exit(1);
}
const testDir = 'test/integration';
const result = spawnSync(process.execPath, ['--test', testDir], {
  stdio: 'inherit',
  env: process.env,
  cwd: process.cwd()
});
process.exit(result.status ?? 1);

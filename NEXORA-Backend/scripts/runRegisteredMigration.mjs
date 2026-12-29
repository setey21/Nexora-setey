import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function runRegisteredMigration(version, moduleUrl) {
  const runner = fileURLToPath(new URL('./apply-migrations.mjs', moduleUrl));
  const result = spawnSync(process.execPath, [runner, `--only=${version}`], {
    stdio: 'inherit',
    env: process.env,
    cwd: fileURLToPath(new URL('../', moduleUrl))
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
    return false;
  }
  return true;
}

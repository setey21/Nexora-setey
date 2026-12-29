import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

process.env.NODE_ENV = 'test';
const unitTests = readdirSync('test')
  .filter(file => file.endsWith('.test.js'))
  .map(file => `test/${file}`);
const result = spawnSync(process.execPath, ['--test', ...unitTests], {
  stdio: 'inherit',
  env: process.env,
  cwd: process.cwd()
});
process.exit(result.status ?? 1);

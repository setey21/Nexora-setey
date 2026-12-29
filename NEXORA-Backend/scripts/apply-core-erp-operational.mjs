import { runRegisteredMigration } from './runRegisteredMigration.mjs';

if (!runRegisteredMigration('010', import.meta.url)) process.exit(process.exitCode || 1);

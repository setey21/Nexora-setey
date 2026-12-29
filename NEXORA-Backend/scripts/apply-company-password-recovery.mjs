import { runRegisteredMigration } from './runRegisteredMigration.mjs';

if (!runRegisteredMigration('008', import.meta.url)) process.exit(process.exitCode || 1);

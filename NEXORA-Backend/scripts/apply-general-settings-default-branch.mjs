import { runRegisteredMigration } from './runRegisteredMigration.mjs';

if (!runRegisteredMigration('009', import.meta.url)) process.exit(process.exitCode || 1);

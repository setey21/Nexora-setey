import 'dotenv/config';
import { createApp } from './app.js';
import { pool } from './config/db.js';
import { validateEnvironment } from './config/env.js';

const environment = validateEnvironment();
const server = createApp().listen(environment.port, () => {
  console.log(`NEXORA backend listening on port ${environment.port}.`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`NEXORA backend received ${signal}; draining requests and closing PostgreSQL pool.`);
  server.close(error => {
    if (error) {
      console.error('HTTP server shutdown failed.', { code: error.code || 'UNKNOWN' });
      process.exitCode = 1;
    }
    pool.end().then(() => {
      console.log('PostgreSQL pool closed.');
    }).catch(poolError => {
      console.error('PostgreSQL pool shutdown failed.', { code: poolError.code || 'UNKNOWN' });
      process.exitCode = 1;
    });
  });
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

import 'dotenv/config';

const allowedNodes = new Set(['development', 'test', 'production']);

export function validateEnvironment(environment = process.env) {
  const nodeEnv = environment.NODE_ENV || 'development';
  if (!allowedNodes.has(nodeEnv)) {
    throw new Error(`NODE_ENV must be one of: ${[...allowedNodes].join(', ')}.`);
  }

  const databaseUrl = nodeEnv === 'test'
    ? environment.TEST_DATABASE_URL?.trim()
    : (environment.COMPANY_DATABASE_URL || environment.DATABASE_URL)?.trim();
  const databaseKey = nodeEnv === 'test' ? 'TEST_DATABASE_URL' : 'DATABASE_URL';

  if (!databaseUrl) throw new Error(`${databaseKey} is required when NODE_ENV=${nodeEnv}.`);
  if (nodeEnv === 'test' && databaseUrl === environment.DATABASE_URL?.trim()) {
    throw new Error('TEST_DATABASE_URL must differ from DATABASE_URL.');
  }

  const port = Number(environment.PORT || 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  const sessionSecret = environment.SESSION_SECRET?.trim();
  if (!sessionSecret || sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET is required and must be at least 32 characters.');
  }

  if (!environment.FRONTEND_ORIGIN?.trim() && nodeEnv === 'production') {
    throw new Error('FRONTEND_ORIGIN is required in production.');
  }
  if (environment.DATABASE_SSL && environment.DATABASE_SSL.trim().toLowerCase() !== 'true') {
    throw new Error('DATABASE_SSL must be true; certificate verification cannot be disabled.');
  }

  return {
    nodeEnv,
    port,
    databaseUrl,
    databaseKey,
    sessionSecret,
    frontendOrigins: (environment.FRONTEND_ORIGIN || 'http://localhost:5173')
      .split(',')
      .map(origin => origin.trim())
      .filter(Boolean)
  };
}

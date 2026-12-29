import { parse } from 'pg-connection-string';

export function normalizeVerifiedSslUrl(connectionString) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('PostgreSQL connection URL is invalid.');
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('PostgreSQL connection URL must use the postgres protocol.');
  }

  url.searchParams.set('sslmode', 'verify-full');
  url.searchParams.delete('uselibpqcompat');
  return url.toString();
}

export function samePostgresTarget(firstConnectionString, secondConnectionString) {
  let first;
  let second;
  try {
    first = new URL(firstConnectionString);
    second = new URL(secondConnectionString);
  } catch {
    throw new Error('PostgreSQL connection URL is invalid.');
  }

  const databaseIdentity = url => ({
    host: url.hostname.toLowerCase(),
    port: url.port || '5432',
    database: decodeURIComponent(url.pathname.replace(/^\/+/, ''))
  });
  const firstTarget = databaseIdentity(first);
  const secondTarget = databaseIdentity(second);
  return firstTarget.host === secondTarget.host
    && firstTarget.port === secondTarget.port
    && firstTarget.database === secondTarget.database;
}

export function createPostgresConnectionConfig(connectionString) {
  const config = parse(normalizeVerifiedSslUrl(connectionString));
  const parsedSsl = config.ssl && typeof config.ssl === 'object' ? config.ssl : {};
  config.ssl = { ...parsedSsl, rejectUnauthorized: true };
  return config;
}

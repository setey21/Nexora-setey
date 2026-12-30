import pg from 'pg';
import 'dotenv/config';
import {
  createPostgresConnectionConfig,
  normalizeVerifiedSslUrl,
  samePostgresTarget
} from './postgresConnection.js';
import { registerPoolErrorHandler } from '../database/poolErrorHandler.js';
import { clearCompanyContextOnConnect } from '../services/companyContext.js';

export function databaseConnectionConfig(environment = process.env) {
  const testMode = environment.NODE_ENV === 'test';
  const connectionString = (testMode
    ? environment.TEST_DATABASE_URL
    : environment.COMPANY_DATABASE_URL || environment.DATABASE_URL)?.trim();
  if (testMode && !connectionString) {
    throw new Error('TEST_DATABASE_URL is required when NODE_ENV=test. Production DATABASE_URL will not be used.');
  }
  if (!connectionString) {
    throw new Error(`${testMode ? 'TEST_DATABASE_URL' : 'DATABASE_URL'} is required.`);
  }
  if (testMode && environment.DATABASE_URL
    && samePostgresTarget(connectionString, environment.DATABASE_URL.trim())) {
    throw new Error('TEST_DATABASE_URL must target a different database endpoint from DATABASE_URL.');
  }
  return createPostgresConnectionConfig(connectionString);
}

export function requireVerifiedTestDatabaseConfig(environment = process.env) {
  if (environment.NODE_ENV !== 'test') {
    throw new Error('A test database may only be selected with NODE_ENV=test.');
  }
  if (!environment.TEST_DATABASE_URL?.trim()) {
    throw new Error('TEST_DATABASE_URL is required when NODE_ENV=test.');
  }
  if (environment.DATABASE_URL
    && samePostgresTarget(environment.TEST_DATABASE_URL.trim(), environment.DATABASE_URL.trim())) {
    throw new Error('TEST_DATABASE_URL must target a different database endpoint from DATABASE_URL.');
  }
  return normalizeVerifiedSslUrl(environment.TEST_DATABASE_URL.trim());
}

export function databasePoolOptions(environment = process.env) {
  return {
    ...databaseConnectionConfig(environment),
    options: '-c search_path=nexora_super_admin,public',
    max: 5,
    min: 0,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 30000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    maxLifetimeSeconds: 240,
    verify: clearCompanyContextOnConnect
  };
}

export const pool = registerPoolErrorHandler(new pg.Pool(databasePoolOptions()));

export const query = (text, params) => pool.query(text, params);

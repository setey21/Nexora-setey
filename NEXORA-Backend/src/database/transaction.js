import { pool } from '../config/db.js';
import { validateCompanyId, withCompanyContext } from '../services/companyContext.js';

const connectionFailureCodes = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ENOTFOUND',
  '57P01',
  '57P02',
  '57P03'
]);

function isConnectionFailure(error) {
  return typeof error?.code === 'string'
    && (error.code.startsWith('08') || connectionFailureCodes.has(error.code));
}

export async function withTransaction(operation, databasePool = pool, beginStatement = 'BEGIN') {
  if (typeof operation !== 'function') {
    throw new TypeError('A transaction operation is required.');
  }
  const client = await databasePool.connect();
  let transactionMayBeActive = false;
  let releaseError;
  try {
    transactionMayBeActive = true;
    await client.query(beginStatement);
    const result = await operation(client);
    await client.query('COMMIT');
    transactionMayBeActive = false;
    return result;
  } catch (error) {
    if (isConnectionFailure(error)) releaseError = error;
    if (transactionMayBeActive) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError = rollbackError;
        throw new AggregateError(
          [error, rollbackError],
          'The transaction failed and rollback also failed.'
        );
      }
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

async function runCompanyTransaction(companyId, operation, databasePool, beginStatement) {
  const verifiedCompanyId = validateCompanyId(companyId);
  if (typeof operation !== 'function') {
    throw new TypeError('A company transaction operation is required.');
  }
  return withTransaction(
    client => withCompanyContext(client, verifiedCompanyId, operation),
    databasePool,
    beginStatement
  );
}

export function withCompanyTransaction(companyId, operation, databasePool = pool) {
  return runCompanyTransaction(companyId, operation, databasePool, 'BEGIN');
}

export function withCompanyReadOnlyTransaction(companyId, operation, databasePool = pool) {
  return runCompanyTransaction(companyId, operation, databasePool, 'BEGIN READ ONLY');
}

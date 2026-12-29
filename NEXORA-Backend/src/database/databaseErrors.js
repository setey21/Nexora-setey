export function isConnectionError(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  return code.startsWith('08')
    || ['ETIMEDOUT', 'ECONNABORTED', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EPIPE']
      .includes(code)
    || /connection terminated|socket hang up|timeout expired/i.test(message);
}

export function databaseErrorSummary(error) {
  return {
    kind: isConnectionError(error) ? 'connection' : 'database',
    code: error?.code || null
  };
}

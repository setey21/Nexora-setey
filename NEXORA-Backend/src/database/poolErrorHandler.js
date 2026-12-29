function safeErrorMessage(error) {
  return String(error?.message || 'PostgreSQL pool client error')
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, '[redacted PostgreSQL URL]')
    .replace(/\b(password|pass|pwd|user|username)\s*[:=]\s*([^,\s;]+)/gi, '$1=[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 240);
}

export function registerPoolErrorHandler(pool, logger = console) {
  pool.on('error', error => {
    const details = {
      code: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
      message: safeErrorMessage(error),
      pool: {
        total: Number.isInteger(pool.totalCount) ? pool.totalCount : null,
        idle: Number.isInteger(pool.idleCount) ? pool.idleCount : null,
        waiting: Number.isInteger(pool.waitingCount) ? pool.waitingCount : null
      }
    };
    const log = error?.code === 'ECONNRESET' ? logger.warn : logger.error;
    log.call(
      logger,
      'Idle PostgreSQL client failed; pg Pool discards the broken client.',
      details
    );
  });
  return pool;
}

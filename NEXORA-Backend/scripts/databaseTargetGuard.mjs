export function requireExplicitDatabaseTarget() {
  if (process.env.NODE_ENV === 'test') {
    throw new Error('Database write scripts refuse test runner mode; use the integration test framework.');
  }

  const target = process.env.NEXORA_DATABASE_TARGET;
  if (target !== 'development' && target !== 'production') {
    throw new Error('Set NEXORA_DATABASE_TARGET=development or production explicitly.');
  }

  if (target === 'production'
    && process.env.NEXORA_ALLOW_PRODUCTION_WRITE !== 'I_UNDERSTAND_PRODUCTION') {
    throw new Error('Production database writes require explicit NEXORA_ALLOW_PRODUCTION_WRITE approval.');
  }
}

import { randomUUID } from 'node:crypto';

export function errorHandler(error, req, res, _next) {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return res.status(400).json({ error: 'Malformed JSON body.' });
  }

  const requestId = randomUUID();
  const status = Number(error?.status) >= 400 && Number(error?.status) < 600
    ? Number(error.status)
    : 500;

  console.error('API request failed.', {
    requestId,
    method: req.method,
    path: req.originalUrl,
    code: error?.code
  });

  res.status(status).json({
    error: status === 500
      ? 'Unexpected server error.'
      : (error.publicMessage || 'Request failed.'),
    requestId
  });
}

import { Router } from 'express';

export function createHealthRouter(queryFn) {
  const router = Router();
  router.get('/', async (_req, res) => {
    let database = 'disconnected';
    try {
      await queryFn('SELECT 1');
      database = 'connected';
    } catch {
      database = 'disconnected';
    }

    res.status(database === 'connected' ? 200 : 503).json({
      status: database === 'connected' ? 'ok' : 'degraded',
      database,
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
      apiVersion: 'v1'
    });
  });
  return router;
}

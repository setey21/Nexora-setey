import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import superAdminRouter, { superAdminLoginHandler } from './routes/superAdmin.js';
import companyRouter from './routes/company.js';
import generalSettingsRouter from './routes/generalSettings.js';
import erpPartiesRouter from './routes/erpParties.js';
import erpInventoryRouter from './routes/erpInventory.js';
import erpProcurementRouter from './routes/erpProcurement.js';
import erpSalesRouter from './routes/erpSales.js';
import erpWarehouseRouter from './routes/erpWarehouse.js';
import erpSystemInfoRouter, { systemHealthHandler } from './routes/erpSystemInfo.js';
import erpAccountingRouter from './routes/erpAccounting.js';
import { query } from './config/db.js';
import { createHealthRouter } from './routes/health.js';
import { requestLogger } from './middleware/requestLogger.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { noStoreDynamicApi } from './middleware/dynamicApiCache.js';

export function createApp(options = {}) {
  const app = express();
  const queryFn = options.queryFn || query;
  app.use(helmet());
  const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
  const developmentLoopbackOrigins = process.env.NODE_ENV === 'production'
    ? []
    : [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4173',
      'http://127.0.0.1:4173'
    ];
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin) || developmentLoopbackOrigins.includes(origin)) {
        return callback(null, true);
      }
      const error = new Error('Origin is not allowed.');
      error.status = 403;
      return callback(error);
    },
    credentials: true,
    exposedHeaders: ['Content-Disposition']
  }));
  app.use('/api/v1/company/backups/restore', express.raw({
    type: 'application/json',
    limit: '20mb'
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestLogger);
  app.use('/api/v1/company', noStoreDynamicApi);
  app.use('/api/v1/auth', noStoreDynamicApi);
  app.use('/api/v1/admin', noStoreDynamicApi);
  app.use('/api/v1/settings', noStoreDynamicApi);
  app.post('/api/v1/auth/login', superAdminLoginHandler);
  app.use('/api/v1/super-admin', superAdminRouter);
  app.use('/api/v1/company', companyRouter);
  app.use('/api/v1/company', erpPartiesRouter);
  app.use('/api/v1/company', erpInventoryRouter);
  app.use('/api/v1/company', erpProcurementRouter);
  app.use('/api/v1/company', erpSalesRouter);
  app.use('/api/v1/company', erpAccountingRouter);
  app.use('/api/v1/company', erpWarehouseRouter);
  app.use('/api/v1/company', erpSystemInfoRouter);
  app.use('/api/v1/company', erpAccountingRouter);
  app.use('/api/v1/settings', generalSettingsRouter);
  app.get('/api/v1/system/health', systemHealthHandler);
  app.use('/api/v1/auth', companyRouter);
  app.use('/api/v1/admin', companyRouter);
  app.use('/api/v1/health', createHealthRouter(queryFn));
  if (options.configureTestRoutes) options.configureTestRoutes(app);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

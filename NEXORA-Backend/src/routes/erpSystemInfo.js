import { Router } from 'express';
import { query } from '../config/db.js';
import { requireCompanyAuth } from '../middleware/companyAuth.js';

const router = Router();

// Public safe health endpoint (never exposes secrets or connection strings)
export async function systemHealthHandler(_req, res) {
  let dbConnected = false;
  try {
    await query('SELECT 1');
    dbConnected = true;
  } catch {
    dbConnected = false;
  }
  res.status(dbConnected ? 200 : 503).json({
    success: dbConnected,
    data: {
      api: 'AVAILABLE',
      database: dbConnected ? 'CONNECTED' : 'DISCONNECTED',
      auth: dbConnected ? 'AVAILABLE' : 'UNAVAILABLE',
      environment: process.env.NODE_ENV || 'development',
      checkedAt: new Date().toISOString()
    }
  });
}

// Authenticated, company-scoped System Information
router.get('/system-information', requireCompanyAuth, async (req, res) => {
  const companyId = req.companyAuth.company_id;

  const [companyRes, empRes, memRes, branchRes, deptRes, roleRes] = await Promise.all([
    query(`
      SELECT id, company_code, company_name, business_type, status,
             subscription_plan, subscription_status, country, created_at
      FROM public.companies
      WHERE id = $1
    `, [companyId]),
    query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
        COUNT(*) FILTER (WHERE status <> 'ACTIVE')::int AS inactive
      FROM public.erp_parties
      WHERE company_id = $1 AND party_type = 'EMPLOYEE'
    `, [companyId]),
    query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
        COUNT(*) FILTER (WHERE status <> 'ACTIVE')::int AS inactive
      FROM public.company_memberships
      WHERE company_id = $1
    `, [companyId]),
    query(`SELECT COUNT(*)::int AS total FROM public.branches WHERE company_id = $1`, [companyId]),
    query(`SELECT COUNT(*)::int AS total FROM public.departments WHERE company_id = $1`, [companyId]),
    query(`SELECT COUNT(*)::int AS total FROM public.roles WHERE company_id = $1`, [companyId])
  ]);

  res.json({
    success: true,
    data: {
      application: {
        name: 'NEXORA',
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        nodeVersion: process.version
      },
      health: {
        api: 'AVAILABLE',
        database: 'CONNECTED',
        auth: 'AVAILABLE',
        checkedAt: new Date().toISOString()
      },
      company: companyRes.rows[0] || null,
      employees: {
        total: empRes.rows[0].total,
        active: empRes.rows[0].active,
        inactive: empRes.rows[0].inactive
      },
      memberships: {
        total: memRes.rows[0].total,
        active: memRes.rows[0].active,
        inactive: memRes.rows[0].inactive
      },
      organization: {
        branches: branchRes.rows[0].total,
        departments: deptRes.rows[0].total,
        roles: roleRes.rows[0].total
      }
    }
  });
});

export default router;

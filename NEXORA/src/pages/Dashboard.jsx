import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CircleDollarSign, PackageCheck, RefreshCw } from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import { getCompanyDashboard } from '../services/authApi';

const inventoryStates = [
  { name: 'Available', color: '#4b9360' },
  { name: 'Low stock', color: '#d69b32' },
  { name: 'Expired', color: '#dc4c4c' },
  { name: 'Out of stock', color: '#8291a2' }
];

function parseDate(value) {
  const dateValue = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return null;
  const date = new Date(`${dateValue}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function createMonthlyData(now) {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
    return {
      key: monthKey(date),
      month: date.toLocaleDateString('en-US', { month: 'short' }),
      sales: 0,
      received: 0,
      issued: 0,
      movementCount: 0
    };
  });
}

function saleAmount(sale) {
  const amount = Number(sale.grandTotal || sale.totalAmount || 0);
  return Number.isFinite(amount) ? amount : 0;
}

export default function Dashboard() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [backendDashboard, setBackendDashboard] = useState(null);
  const [dashboardError, setDashboardError] = useState('');
  const data = useMemo(() => ({
    items: [],
    products: [],
    sales: [],
    creditSales: [],
    stockBalances: [],
    stockMovements: [],
    miscLibraries: {}
  }), [refreshKey]);

  useEffect(() => {
    let active = true;
    setDashboardError('');
    getCompanyDashboard()
      .then(result => { if (active) setBackendDashboard(result); })
      .catch(error => { if (active) setDashboardError(error.message || 'Could not load company dashboard.'); });
    return () => { active = false; };
  }, [refreshKey]);

  const items = data.items || [];
  const products = data.products || [];
  const sales = [...(data.sales || []), ...(data.creditSales || [])].filter(sale => sale.status !== 'Cancelled');
  const salesTransactionCount = new Set(sales.map(sale => sale.voucherId || sale.id)).size;
  const stockBalances = data.stockBalances || [];
  const stockMovements = data.stockMovements || [];
  const quantityByItem = new Map();
  stockBalances.forEach(row => {
    const previousQuantity = quantityByItem.has(row.item) ? quantityByItem.get(row.item) : 0;
    quantityByItem.set(row.item, previousQuantity + Number(row.quantity || 0));
  });
  const now = new Date();
  const in30Days = new Date(now);
  in30Days.setDate(now.getDate() + 30);

  const quantityForItem = item => quantityByItem.get(item.name || item.code) ?? 0;
  const lowStockItems = items.filter(item => Number(item.minimumStock || 0) > quantityForItem(item));
  const expiringItems = items.filter(item => {
    const expiry = parseDate(item.expiryDate);
    return expiry && expiry <= in30Days;
  });
  const expiredCount = expiringItems.filter(item => parseDate(item.expiryDate) < now).length;
  const upcomingExpiryCount = Math.max(0, expiringItems.length - expiredCount);
  const salesTotal = sales.reduce((sum, sale) => sum + saleAmount(sale), 0);
  const baseCurrency = (data.miscLibraries?.currencies || [])
    .find(currency => currency.isBaseCurrency && currency.status !== 'Inactive')
    || (data.miscLibraries?.currencies || [])[0];
  const decimalPlaces = Number.isInteger(Number(baseCurrency?.decimalPlaces))
    && Number(baseCurrency.decimalPlaces) >= 0
    && Number(baseCurrency.decimalPlaces) <= 6
    ? Number(baseCurrency.decimalPlaces)
    : 2;
  const formatCurrency = amount => {
    const formatted = Number(amount || 0).toLocaleString(undefined, {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces
    });
    if (baseCurrency?.symbol) {
      const gap = baseCurrency.symbol.length === 1 ? '' : ' ';
      return `${baseCurrency.symbol}${gap}${formatted}`;
    }
    return baseCurrency?.code ? `${baseCurrency.code} ${formatted}` : formatted;
  };
  const formatCompactCurrency = amount => {
    const formatted = Number(amount || 0).toLocaleString(undefined, {
      notation: 'compact',
      maximumFractionDigits: 1
    });
    return baseCurrency?.symbol ? `${baseCurrency.symbol}${formatted}` : formatted;
  };

  const monthlyData = backendDashboard?.monthly?.length
    ? backendDashboard.monthly.map((month, index) => ({
        key: month.key || `month-${index}`,
        month: month.month,
        sales: Number(month.sales || 0),
        received: Number(month.received || 0),
        issued: Number(month.issued || 0),
        movementCount: Number(month.movementCount || 0)
      }))
    : createMonthlyData(now);
  const monthsByKey = new Map(monthlyData.map(month => [month.key, month]));
  let salesInPeriod = 0;
  sales.forEach(sale => {
    const date = parseDate(sale.date || sale.saleDate);
    const month = date && monthsByKey.get(monthKey(date));
    if (!month) return;
    month.sales += saleAmount(sale);
    salesInPeriod += 1;
  });
  stockMovements.forEach(movement => {
    const date = parseDate(movement.date);
    const month = date && monthsByKey.get(monthKey(date));
    if (!month) return;
    const received = Number(movement.received || 0);
    const issued = Number(movement.issued || 0);
    month.received += Number.isFinite(received) ? received : 0;
    month.issued += Number.isFinite(issued) ? issued : 0;
    if (received || issued) month.movementCount += 1;
  });
  const hasSalesInPeriod = backendDashboard
    ? Number(backendDashboard.salesTransactions || 0) > 0
    : salesInPeriod > 0;
  const hasMovementsInPeriod = backendDashboard
    ? monthlyData.some(month => month.movementCount > 0)
    : monthlyData.some(month => month.movementCount > 0);

  const inventoryItems = backendDashboard
    ? Array.from({ length: Number(backendDashboard.inventory?.items || 0) })
    : [...items, ...products];
  const inventorySummary = backendDashboard
    ? [
        { name: 'Available', color: '#4b9360', value: Number(backendDashboard.inventory?.available || 0) },
        { name: 'Low stock', color: '#d69b32', value: Number(backendDashboard.inventory?.lowStock || 0) },
        { name: 'Expired', color: '#dc4c4c', value: Number(backendDashboard.inventory?.expired || 0) },
        { name: 'Out of stock', color: '#8291a2', value: Number(backendDashboard.inventory?.outOfStock || 0) }
      ]
    : inventoryStates.map(state => ({ ...state, value: 0 }));
  if (!backendDashboard) {
    inventoryItems.forEach(item => {
      const quantity = quantityForItem(item);
      const expiry = parseDate(item.expiryDate);
      const status = expiry && expiry < now
        ? 'Expired'
        : Number(item.minimumStock || 0) > quantity
          ? 'Low stock'
          : quantity > 0
            ? 'Available'
            : 'Out of stock';
      const entry = inventorySummary.find(row => row.name === status);
      entry.value += 1;
    });
  }
  const visibleInventorySummary = inventorySummary.filter(row => row.value > 0);

  return (
    <div className="dashboard">
      <div className="page-heading">
        <div><p>Overview</p><h1>Business Dashboard</h1></div>
        <button
          className="icon-button refresh-button"
          onClick={() => setRefreshKey(value => value + 1)}
          title="Refresh dashboard"
          aria-label="Refresh dashboard"
        >
          <RefreshCw aria-hidden="true" /><span>Refresh</span>
        </button>
      </div>

      {dashboardError && <div className="error-banner" role="alert">{dashboardError}</div>}
      {backendDashboard && <div className="success-banner" role="status">
        Backend company: {backendDashboard.company.name} ({backendDashboard.company.code})
        {backendDashboard.company.branch ? ` – ${backendDashboard.company.branch}` : ''}
      </div>}
      {backendDashboard?.operations?.available === false && <div className="dashboard-info-banner" role="status">
        {backendDashboard.operations.reason} Operational charts are not populated from browser demo data.
      </div>}

      <div className="metric-grid">
        <div className="metric-card lime">
          <div className="metric-title"><PackageCheck aria-hidden="true" /><span>Users</span></div>
          <strong>{backendDashboard?.counts?.users ?? '—'}</strong>
          <small>Company memberships</small>
        </div>
        <div className="metric-card red">
          <div className="metric-title"><CalendarClock aria-hidden="true" /><span>Branches</span></div>
          <strong>{backendDashboard?.counts?.branches ?? '—'}</strong>
          <small>Tenant branches</small>
        </div>
        <div className="metric-card blue">
          <div className="metric-title"><CircleDollarSign aria-hidden="true" /><span>Departments</span></div>
          <strong>{backendDashboard?.counts?.departments ?? '—'}</strong>
          <small>Tenant departments</small>
        </div>
      </div>

      <div className="dashboard-chart-grid">
        <section className="panel dashboard-chart-card">
          <div className="panel-head dashboard-chart-heading">
            <div><h2>Sales Performance</h2><p>Monthly sales over the last 12 months</p></div>
          </div>
          {hasSalesInPeriod ? (
            <div className="dashboard-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="dashboardSalesFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#477db5" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#477db5" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e9eef2" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: '#718096', fontSize: 11 }} />
                  <YAxis
                    width={58}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: '#718096', fontSize: 11 }}
                    tickFormatter={formatCompactCurrency}
                  />
                  <Tooltip formatter={value => [formatCurrency(Number(value)), 'Sales']} />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    name="Sales"
                    stroke="#477db5"
                    strokeWidth={2.5}
                    fill="url(#dashboardSalesFill)"
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : <div className="dashboard-empty-state">No sales recorded in the last 12 months.</div>}
        </section>

        <section className="panel dashboard-chart-card">
          <div className="panel-head dashboard-chart-heading">
            <div><h2>Inventory Overview</h2><p>Items and products by stock status</p></div>
          </div>
          {inventoryItems.length ? (
            <div className="dashboard-inventory-layout">
              <div className="dashboard-donut">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={visibleInventorySummary}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="62%"
                      outerRadius="88%"
                      paddingAngle={3}
                      stroke="#fff"
                      strokeWidth={2}
                    >
                      {visibleInventorySummary.map(entry => <Cell key={entry.name} fill={entry.color} />)}
                    </Pie>
                    <Tooltip formatter={(value, name) => [`${value} items`, name]} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="dashboard-donut-total"><strong>{inventoryItems.length}</strong><span>items</span></div>
              </div>
              <ul className="dashboard-inventory-legend">
                {visibleInventorySummary.map(entry => (
                  <li key={entry.name}>
                    <span className="dashboard-legend-swatch" style={{ backgroundColor: entry.color }} />
                    <span>{entry.name}</span><strong>{entry.value}</strong>
                  </li>
                ))}
              </ul>
            </div>
          ) : <div className="dashboard-empty-state">No inventory records available.</div>}
        </section>

        <section className="panel dashboard-chart-card dashboard-movement-card">
          <div className="panel-head dashboard-chart-heading">
            <div><h2>Inventory Movement</h2><p>Monthly received and issued quantities</p></div>
          </div>
          {hasMovementsInPeriod ? (
            <div className="dashboard-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="#e9eef2" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: '#718096', fontSize: 11 }} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#718096', fontSize: 11 }} />
                  <Tooltip formatter={(value, name) => [`${value} units`, name]} />
                  <Legend />
                  <Bar dataKey="received" name="Received" fill="#3c8b58" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="issued" name="Issued" fill="#d98533" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <div className="dashboard-empty-state">No inventory movements recorded in the last 12 months.</div>}
        </section>
      </div>
    </div>
  );
}

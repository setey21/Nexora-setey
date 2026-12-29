-- Additive core ERP tables. These are intentionally separate from the
-- nexora_super_admin schema and use public.companies as the tenant registry.

CREATE TABLE IF NOT EXISTS public.erp_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('ITEM','PRODUCT','SERVICE')),
  code VARCHAR(100),
  name VARCHAR(255) NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, kind, code),
  UNIQUE (company_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_parties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  party_type VARCHAR(20) NOT NULL CHECK (party_type IN ('CUSTOMER','SUPPLIER','EMPLOYEE')),
  code VARCHAR(100),
  name VARCHAR(255) NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, party_type, code),
  UNIQUE (company_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  code VARCHAR(100),
  name VARCHAR(255) NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code),
  UNIQUE (company_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  sale_type VARCHAR(20) NOT NULL CHECK (sale_type IN ('CASH','CREDIT')),
  voucher_number VARCHAR(100) NOT NULL,
  customer_party_id UUID,
  sale_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'Pending',
  currency VARCHAR(10),
  subtotal NUMERIC(18,4) NOT NULL DEFAULT 0,
  discount NUMERIC(18,4) NOT NULL DEFAULT 0,
  tax NUMERIC(18,4) NOT NULL DEFAULT 0,
  total NUMERIC(18,4) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(18,4) NOT NULL DEFAULT 0,
  balance NUMERIC(18,4) NOT NULL DEFAULT 0,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, voucher_number),
  UNIQUE (company_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_sales_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  sale_id UUID NOT NULL,
  item_id UUID,
  quantity NUMERIC(18,4) NOT NULL DEFAULT 0,
  unit_price NUMERIC(18,4) NOT NULL DEFAULT 0,
  discount NUMERIC(18,4) NOT NULL DEFAULT 0,
  tax NUMERIC(18,4) NOT NULL DEFAULT 0,
  total NUMERIC(18,4) NOT NULL DEFAULT 0,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  FOREIGN KEY (company_id, sale_id) REFERENCES public.erp_sales(company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES public.erp_items(company_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_stock_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  store_id UUID NOT NULL,
  item_id UUID NOT NULL,
  quantity NUMERIC(18,4) NOT NULL DEFAULT 0,
  unit_cost NUMERIC(18,4) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, store_id, item_id),
  FOREIGN KEY (company_id, store_id) REFERENCES public.erp_stores(company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES public.erp_items(company_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  store_id UUID,
  item_id UUID NOT NULL,
  document_type VARCHAR(50) NOT NULL,
  document_id UUID,
  movement_type VARCHAR(20) NOT NULL,
  quantity_delta NUMERIC(18,4) NOT NULL,
  balance_after NUMERIC(18,4),
  unit_cost NUMERIC(18,4),
  movement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (company_id, store_id) REFERENCES public.erp_stores(company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES public.erp_items(company_id, id)
);

-- Generic operational documents for purchase, issue, transfer, return,
-- adjustment, consumption and sales-return workflows not covered by
-- normalized sales above. module_key and JSONB data preserve module-specific fields.
CREATE TABLE IF NOT EXISTS public.erp_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  module_key VARCHAR(50) NOT NULL,
  voucher_number VARCHAR(100),
  document_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(30) NOT NULL DEFAULT 'Pending',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_document_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  document_id UUID NOT NULL,
  item_id UUID,
  quantity NUMERIC(18,4) NOT NULL DEFAULT 0,
  unit_cost NUMERIC(18,4) NOT NULL DEFAULT 0,
  total NUMERIC(18,4) NOT NULL DEFAULT 0,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  FOREIGN KEY (company_id, document_id) REFERENCES public.erp_documents(company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES public.erp_items(company_id, id)
);

CREATE INDEX IF NOT EXISTS erp_items_company_kind_idx ON public.erp_items(company_id,kind);
CREATE INDEX IF NOT EXISTS erp_parties_company_type_idx ON public.erp_parties(company_id,party_type);
CREATE INDEX IF NOT EXISTS erp_sales_company_date_idx ON public.erp_sales(company_id,sale_date);
CREATE INDEX IF NOT EXISTS erp_stock_balances_company_item_idx ON public.erp_stock_balances(company_id,item_id);
CREATE INDEX IF NOT EXISTS erp_stock_movements_company_date_idx ON public.erp_stock_movements(company_id,movement_date);
CREATE INDEX IF NOT EXISTS erp_documents_company_module_idx ON public.erp_documents(company_id,module_key);

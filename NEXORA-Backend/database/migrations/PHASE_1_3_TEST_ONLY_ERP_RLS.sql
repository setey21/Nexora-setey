-- TEST BRANCH ONLY. Apply only after Neon branch identity and SQL review approval.
-- This migration does not modify production migration scripts or production databases.

BEGIN;

DO $$
DECLARE
  target_table text;
  direct_tables text[] := ARRAY[
    'erp_account_balances','erp_bank_accounts','erp_chart_of_accounts',
    'erp_document_sequences','erp_fiscal_periods','erp_item_batches',
    'erp_item_consumptions','erp_item_serial_numbers','erp_items',
    'erp_journal_entries','erp_parties','erp_payments','erp_purchase_orders',
    'erp_sales','erp_stock_adjustments','erp_stock_balances',
    'erp_stock_counts','erp_stock_issues','erp_stock_movements',
    'erp_stock_returns','erp_stock_transfers','erp_store_requests',
    'erp_stores','erp_tax_rates','erp_goods_receipts','erp_documents'
  ];
BEGIN
  FOREACH target_table IN ARRAY direct_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target_table);
    IF EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname='public'
        AND p.tablename=target_table
        AND p.policyname='tenant_erp_direct'
    ) THEN
      EXECUTE format('DROP POLICY tenant_erp_direct ON public.%I', target_table);
    END IF;
    EXECUTE format(
      'CREATE POLICY tenant_erp_direct ON public.%I FOR ALL ' ||
      'USING (company_id::text = NULLIF(current_setting(''app.current_company_id'', true), '''')) ' ||
      'WITH CHECK (company_id::text = NULLIF(current_setting(''app.current_company_id'', true), ''''))',
      target_table
    );
  END LOOP;
END $$;

-- Direct-child tables also require their parent company to match the tenant context.
DO $$
DECLARE
  mapping record;
BEGIN
  FOR mapping IN
    SELECT * FROM (VALUES
      ('erp_document_lines','erp_documents','document_id'),
      ('erp_goods_receipt_lines','erp_goods_receipts','receipt_id'),
      ('erp_item_consumption_lines','erp_item_consumptions','consumption_id'),
      ('erp_journal_entry_lines','erp_journal_entries','journal_entry_id'),
      ('erp_payment_allocations','erp_payments','payment_id'),
      ('erp_purchase_order_lines','erp_purchase_orders','purchase_order_id'),
      ('erp_sales_lines','erp_sales','sale_id'),
      ('erp_stock_adjustment_lines','erp_stock_adjustments','adjustment_id'),
      ('erp_stock_count_lines','erp_stock_counts','count_id'),
      ('erp_stock_issue_lines','erp_stock_issues','issue_id'),
      ('erp_stock_return_lines','erp_stock_returns','return_id'),
      ('erp_stock_transfer_lines','erp_stock_transfers','transfer_id'),
      ('erp_store_request_lines','erp_store_requests','request_id')
    ) AS m(table_name,parent_table,parent_fk)
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', mapping.table_name);
    IF EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname='public'
        AND p.tablename=mapping.table_name
        AND p.policyname='tenant_erp_direct'
    ) THEN
      EXECUTE format('DROP POLICY tenant_erp_direct ON public.%I', mapping.table_name);
    END IF;
    EXECUTE format(
      'CREATE POLICY tenant_erp_direct ON public.%I FOR ALL ' ||
      'USING (company_id::text = NULLIF(current_setting(''app.current_company_id'', true), '''') ' ||
      'AND EXISTS (SELECT 1 FROM public.%I p WHERE p.id = %I.%I AND p.company_id = %I.company_id)) ' ||
      'WITH CHECK (company_id::text = NULLIF(current_setting(''app.current_company_id'', true), '''') ' ||
      'AND EXISTS (SELECT 1 FROM public.%I p WHERE p.id = %I.%I AND p.company_id = %I.company_id))',
      mapping.table_name,
      mapping.parent_table, mapping.table_name, mapping.parent_fk, mapping.table_name,
      mapping.parent_table, mapping.table_name, mapping.parent_fk, mapping.table_name
    );
  END LOOP;
END $$;

-- Companies: ordinary users may access only their own authorized company record.
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='companies'
      AND policyname='companies_self_tenant'
  ) THEN
    DROP POLICY companies_self_tenant ON public.companies;
  END IF;
END $$;
CREATE POLICY companies_self_tenant ON public.companies FOR ALL
  USING (id::text = NULLIF(current_setting('app.current_company_id', true), ''))
  WITH CHECK (id::text = NULLIF(current_setting('app.current_company_id', true), ''));

COMMIT;

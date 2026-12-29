import { z } from 'zod';

const DEFAULT_PREFIXES = {
  purchase_order: 'PO',
  goods_receipt: 'GRN',
  sale: 'INV',
  store_request: 'SRQ',
  stock_issue: 'ISS',
  stock_transfer: 'TRF',
  stock_return: 'RET',
  stock_adjustment: 'ADJ',
  stock_count: 'CNT',
  item_consumption: 'CON',
  journal_entry: 'JE',
  payment: 'PAY'
};

const moduleKeySchema = z.string().trim().min(1).max(80);

/**
 * Generates the next concurrency-safe document number for a company and module.
 * Must be called with an active PostgreSQL transaction client.
 */
export async function nextDocumentNumber(client, {
  companyId,
  moduleKey,
  prefix = null,
  paddingLength = 6,
  financialYear = null
}) {
  const validModuleKey = moduleKeySchema.parse(moduleKey);
  const fy = financialYear || String(new Date().getUTCFullYear());
  const effectivePrefix = prefix ?? (DEFAULT_PREFIXES[validModuleKey] || validModuleKey.toUpperCase().slice(0, 6));

  await client.query(`
    INSERT INTO public.erp_document_sequences
      (company_id, module_key, prefix, next_number, padding_length, financial_year)
    VALUES ($1, $2, $3, 1, $4, $5)
    ON CONFLICT (company_id, module_key, financial_year) DO NOTHING
  `, [companyId, validModuleKey, effectivePrefix, paddingLength, fy]);

  const seq = await client.query(`
    SELECT id, prefix, next_number, padding_length
    FROM public.erp_document_sequences
    WHERE company_id = $1 AND module_key = $2 AND financial_year = $3
    FOR UPDATE
  `, [companyId, validModuleKey, fy]);

  if (!seq.rowCount) {
    throw new Error(`Unable to allocate document sequence for ${validModuleKey}.`);
  }

  const row = seq.rows[0];
  const current = BigInt(row.next_number);
  const next = current + 1n;

  await client.query(`
    UPDATE public.erp_document_sequences
    SET next_number = $2, updated_at = NOW()
    WHERE id = $1
  `, [row.id, next.toString()]);

  const padded = String(current).padStart(Number(row.padding_length) || 6, '0');
  const docPrefix = row.prefix ? `${row.prefix}-` : '';
  return `${docPrefix}${fy}-${padded}`;
}

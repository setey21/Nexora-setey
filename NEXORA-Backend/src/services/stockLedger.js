/**
 * Transactional stock ledger helper.
 * Always executes inside the caller's PostgreSQL transaction client.
 */
export async function applyStockMovement(client, {
  companyId,
  storeId,
  itemId,
  quantityDelta,
  unitCost = null,
  documentType,
  documentId = null,
  movementType,
  movementDate = null,
  data = {}
}) {
  const delta = Number(quantityDelta);
  if (!Number.isFinite(delta) || delta === 0) {
    const err = new Error('Stock quantity delta must be a non-zero number.');
    err.status = 400;
    err.code = 'INVALID_QUANTITY';
    throw err;
  }

  const prefs = await client.query(`
    SELECT negative_stock_allowed
    FROM public.company_preferences
    WHERE company_id = $1
  `, [companyId]);
  const negativeAllowed = Boolean(prefs.rows[0]?.negative_stock_allowed);

  await client.query(`
    INSERT INTO public.erp_stock_balances (company_id, store_id, item_id, quantity, unit_cost)
    VALUES ($1, $2, $3, 0, COALESCE($4, 0))
    ON CONFLICT (company_id, store_id, item_id) DO NOTHING
  `, [companyId, storeId, itemId, unitCost]);

  const balResult = await client.query(`
    SELECT id, quantity, unit_cost
    FROM public.erp_stock_balances
    WHERE company_id = $1 AND store_id = $2 AND item_id = $3
    FOR UPDATE
  `, [companyId, storeId, itemId]);

  const currentQty = Number(balResult.rows[0].quantity);
  const currentCost = Number(balResult.rows[0].unit_cost);
  const nextQty = Number((currentQty + delta).toFixed(4));

  if (nextQty < 0 && !negativeAllowed) {
    const err = new Error(`Insufficient stock for item ${itemId} in store ${storeId}. Available: ${currentQty}, requested change: ${delta}.`);
    err.status = 409;
    err.code = 'INSUFFICIENT_STOCK';
    throw err;
  }

  let nextCost = currentCost;
  if (delta > 0 && unitCost !== null && Number.isFinite(Number(unitCost)) && Number(unitCost) >= 0) {
    const incomingCost = Number(unitCost);
    if (currentQty <= 0) {
      nextCost = incomingCost;
    } else {
      nextCost = Number((((currentQty * currentCost) + (delta * incomingCost)) / nextQty).toFixed(4));
    }
  }

  await client.query(`
    UPDATE public.erp_stock_balances
    SET quantity = $2, unit_cost = $3, updated_at = NOW()
    WHERE id = $1
  `, [balResult.rows[0].id, nextQty, nextCost]);

  const movement = await client.query(`
    INSERT INTO public.erp_stock_movements (
      company_id, store_id, item_id, document_type, document_id,
      movement_type, quantity_delta, balance_after, unit_cost,
      movement_date, data
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::date, CURRENT_DATE), $11::jsonb)
    RETURNING *
  `, [
    companyId,
    storeId,
    itemId,
    documentType,
    documentId,
    movementType,
    delta,
    nextQty,
    unitCost !== null ? Number(unitCost) : currentCost,
    movementDate,
    JSON.stringify(data || {})
  ]);

  return {
    balance: { storeId, itemId, quantity: nextQty, unitCost: nextCost },
    movement: movement.rows[0]
  };
}

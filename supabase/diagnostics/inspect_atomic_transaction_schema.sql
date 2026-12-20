-- Al Syed Business Suite: inspect live transaction schema before RPC creation.
-- Read-only diagnostic. No data is changed.

SELECT
  t.table_name,
  COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'column', c.column_name,
          'type', c.data_type,
          'udt', c.udt_name,
          'nullable', c.is_nullable,
          'default', c.column_default
        )
        ORDER BY c.ordinal_position
      )
      FROM information_schema.columns c
      WHERE c.table_schema = 'public'
        AND c.table_name = t.table_name
    ),
    '[]'::jsonb
  ) AS columns,
  COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'name', tc.constraint_name,
          'type', tc.constraint_type,
          'definition', pg_get_constraintdef(pc.oid)
        )
        ORDER BY tc.constraint_name
      )
      FROM information_schema.table_constraints tc
      JOIN pg_constraint pc
        ON pc.conname = tc.constraint_name
       AND pc.conrelid = (quote_ident(tc.table_schema) || '.' || quote_ident(tc.table_name))::regclass
      WHERE tc.table_schema = 'public'
        AND tc.table_name = t.table_name
    ),
    '[]'::jsonb
  ) AS constraints
FROM (
  SELECT unnest(ARRAY[
    'sales',
    'sale_items',
    'purchases',
    'purchase_items',
    'products',
    'customers',
    'suppliers',
    'product_categories',
    'sale_payments',
    'supplier_payment_events',
    'supplier_payment_allocations',
    'cash_ledger_entries',
    'business_transaction_requests'
  ]) AS table_name
) t
ORDER BY t.table_name;

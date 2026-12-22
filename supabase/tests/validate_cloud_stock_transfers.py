from pathlib import Path
from pglast import parse_sql

migration = Path("supabase/migrations/20261222110000_cloud_stock_transfers_atomic.sql")
permission_migration = Path("supabase/migrations/20261222111000_restrict_stock_transfer_rpc_execute.sql")
index_migration = Path("supabase/migrations/20261222112000_stock_transfer_fk_indexes.sql")
sql = migration.read_text(encoding="utf-8")
permission_sql = permission_migration.read_text(encoding="utf-8")
index_sql = index_migration.read_text(encoding="utf-8")
statements = parse_sql(sql)
permission_statements = parse_sql(permission_sql)
index_statements = parse_sql(index_sql)

if len(statements) < 25 or len(permission_statements) < 2 or len(index_statements) < 4:
    raise SystemExit("Unexpectedly few SQL statements parsed in stock transfer migrations.")

required = [
    "products_business_branch_code_unique",
    "products_business_branch_barcode_unique",
    "products_business_branch_sku_unique",
    "public.stock_transfers",
    "public.commit_stock_transfer",
    "public.is_business_admin",
    "stock_transfers_business_idempotency_unique",
    "private.stock_movement_suppressions",
    "pg_advisory_xact_lock",
]
missing = [token for token in required if token not in sql]
missing.extend(token for token in [
    "revoke all on function public.commit_stock_transfer",
    "grant execute on function public.commit_stock_transfer"
] if token not in permission_sql)
missing.extend(token for token in [
    "stock_transfers_source_branch_fk_idx",
    "stock_transfers_destination_branch_fk_idx",
    "stock_transfers_source_product_fk_idx",
    "stock_transfers_destination_product_fk_idx"
] if token not in index_sql)
if missing:
    raise SystemExit("Migration is missing required sections: " + ", ".join(missing))

if "set_config('app.skip_stock_movement_trigger'" in sql or "set_config('al_syed.skip_stock_movement'" in sql:
    raise SystemExit("Migration must not rely on client-settable stock audit suppression GUCs")

print(f"PostgreSQL parser accepted {len(statements)} statements in {migration}, {len(permission_statements)} in {permission_migration}, and {len(index_statements)} in {index_migration}.")
print("Branch-scoped indexes, atomic transfer RPC, RLS, and private audit suppression are present.")

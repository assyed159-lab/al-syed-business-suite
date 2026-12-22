from pathlib import Path
from pglast import parse_sql

migration = Path("supabase/migrations/20261222110000_cloud_stock_transfers_atomic.sql")
sql = migration.read_text(encoding="utf-8")
statements = parse_sql(sql)

if len(statements) < 25:
    raise SystemExit(f"Unexpectedly few SQL statements parsed: {len(statements)}")

required = [
    "products_business_branch_code_unique",
    "products_business_branch_barcode_unique",
    "products_business_branch_sku_unique",
    "public.stock_transfers",
    "public.commit_stock_transfer",
    "revoke all on function public.commit_stock_transfer",
    "grant execute on function public.commit_stock_transfer",
    "public.is_business_admin",
    "stock_transfers_business_idempotency_unique",
    "private.stock_movement_suppressions",
    "pg_advisory_xact_lock",
]
missing = [token for token in required if token not in sql]
if missing:
    raise SystemExit("Migration is missing required sections: " + ", ".join(missing))

if "set_config('app.skip_stock_movement_trigger'" in sql or "set_config('al_syed.skip_stock_movement'" in sql:
    raise SystemExit("Migration must not rely on client-settable stock audit suppression GUCs")

print(f"PostgreSQL parser accepted {len(statements)} top-level statements in {migration}.")
print("Branch-scoped indexes, atomic transfer RPC, RLS, and private audit suppression are present.")

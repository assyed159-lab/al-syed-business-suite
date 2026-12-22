from pathlib import Path
from pglast import parse_sql

migration = Path("supabase/migrations/20261221100000_cloud_stock_transfers.sql")
sql = migration.read_text(encoding="utf-8")
statements = parse_sql(sql)

if len(statements) < 15:
    raise SystemExit(f"Unexpectedly few SQL statements parsed: {len(statements)}")

required = [
    "products_business_branch_code_unique",
    "products_business_branch_barcode_unique",
    "products_business_branch_sku_unique",
    "public.stock_transfers",
    "public.commit_stock_transfer",
    "public.is_business_admin",
    "stock_transfers_business_idempotency_unique",
    "app.skip_stock_movement_trigger",
]
missing = [token for token in required if token not in sql]
if missing:
    raise SystemExit("Migration is missing required sections: " + ", ".join(missing))

print(f"PostgreSQL parser accepted {len(statements)} top-level statements in {migration}.")
print("Stock transfer table, per-branch product indexes, and atomic RPC sections are present.")
print("Note: this is syntax screening, not execution against PostgreSQL.")

from pathlib import Path
from pglast import parse_sql

migration = Path("supabase/migrations/20261221080000_staff_module_permissions.sql")
sql = migration.read_text(encoding="utf-8")

statements = parse_sql(sql)
if len(statements) < 10:
    raise SystemExit(f"Unexpectedly few SQL statements parsed: {len(statements)}")

required = [
    "public.has_branch_access",
    "public.assign_branch_staff_membership",
    "public.update_branch_staff_membership",
    "branch_memberships",
    "policy_migration",
    "rpc_migration",
    "Sales discount permission required",
    "Voucher redemption permission required",
]
missing = [token for token in required if token not in sql]
if missing:
    raise SystemExit("Migration is missing required safety sections: " + ", ".join(missing))

print(f"PostgreSQL parser accepted {len(statements)} top-level statements in {migration}.")
print("Required staff-permission and migration-guard sections are present.")
print("Note: PL/pgSQL bodies are parsed as function bodies by PostgreSQL at execution time; this is syntax screening, not database execution.")

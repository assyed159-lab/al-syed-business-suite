from pathlib import Path
import re

from pglast import parse_sql

migration_dir = Path("supabase/migrations")
migrations = sorted(migration_dir.glob("*.sql"))
if not migrations:
    raise SystemExit(f"No SQL migrations found in {migration_dir}")

versions = {}
total_statements = 0
failures = []

for migration in migrations:
    match = re.match(r"^(\d{12,})_.+\.sql$", migration.name)
    if not match:
        failures.append(f"{migration}: filename does not begin with a timestamp version")
        continue

    version = match.group(1)
    if version in versions:
        failures.append(
            f"Duplicate migration version {version}: {versions[version].name} and {migration.name}"
        )
    else:
        versions[version] = migration

    sql = migration.read_text(encoding="utf-8")
    try:
        statements = parse_sql(sql)
        total_statements += len(statements)
        if not statements:
            failures.append(f"{migration}: no SQL statements found")
    except Exception as exc:
        failures.append(f"{migration}: PostgreSQL parser error: {exc}")

if failures:
    raise SystemExit("Migration syntax validation failed:\n- " + "\n- ".join(failures))

# Keep the focused safety assertions for the strict staff permission migration.
staff_migration = migration_dir / "20261221080000_staff_module_permissions.sql"
staff_sql = staff_migration.read_text(encoding="utf-8")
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
missing = [token for token in required if token not in staff_sql]
if missing:
    raise SystemExit("Staff migration is missing required safety sections: " + ", ".join(missing))

double_slash = chr(92) * 2
single_slash = chr(92)
if (
    "has_branch_access" + double_slash + "(" in staff_sql
    or double_slash + "1" in staff_sql
    or double_slash + "2" in staff_sql
):
    raise SystemExit("Staff migration contains doubled PostgreSQL regex escapes.")
if (
    "has_branch_access" + single_slash + "(" not in staff_sql
    or single_slash + "1" not in staff_sql
    or single_slash + "2" not in staff_sql
):
    raise SystemExit("Staff migration is missing correctly escaped regex captures.")

ordered_versions = sorted(versions)
print(
    f"PostgreSQL parser accepted {total_statements} top-level statements "
    f"across {len(migrations)} migrations."
)
print(f"Migration versions are unique; ordered range: {ordered_versions[0]}–{ordered_versions[-1]}.")
print("Required staff-permission and migration-guard sections are present.")
print(
    "Note: this is whole-directory SQL syntax screening, not a full migration-chain "
    "execution or schema-compatibility test. PL/pgSQL bodies and runtime dependencies "
    "still require execution against a representative PostgreSQL baseline."
)

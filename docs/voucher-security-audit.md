# Voucher and POS Redemption Security Audit

**Status:** Integration branch; production unchanged.  
**Date:** 2026-12-21

## Read-only production findings

- Production voucher table currently contains zero rows.
- No normalized duplicate voucher codes were found.
- No invalid/non-normalized voucher codes were found.
- No voucher rows have a branch/business mismatch.
- Existing RLS policies allow branch members to read vouchers and business admins to manage them. PR #13 adds action-specific staff create/edit/delete policies; those are not yet applied in production.
- No business timezone column/setting was found in the inspected business/settings schema.

## Defects addressed in the integration branch

1. **Voucher code integrity was enforced only in the client.** The table had case-sensitive uniqueness and no server check requiring uppercase normalized codes. Added a strict normalized code check and unique index on normalized code.
2. **Voucher branch/business consistency was not enforced by a composite foreign key.** Replaced the branch-only foreign key with `(branch_id,business_id) -> branches(id,business_id)`.
3. **Voucher use count could be modified by direct REST updates.** Added a trigger that keeps `used_count` server-managed, makes voucher identity/branch immutable, prevents caller-supplied use counts on insert, and controls timestamps. The POS SECURITY DEFINER RPC remains able to increment the count.
4. **Voucher expiry used PostgreSQL `current_date`, which follows the database session timezone (UTC in production), while the app's business date uses Asia/Karachi.** POS now compares against the Asia/Karachi business date to avoid accepting a voucher after local expiry around midnight.

## Disposable PostgreSQL coverage

Extended transaction fixture and POS integration tests to cover:
- Voucher percentage discount calculation and final sale total.
- Loyalty point award on voucher checkout.
- Voucher use count and redemption audit row.
- Exact POS retry does not increment voucher usage or create a second redemption.
- Max-use limit blocks the next sale and leaves stock/sales unchanged.
- Expired voucher rejection using Asia/Karachi business date.
- Non-normalized code rejection, duplicate code rejection and branch/business mismatch rejection.
- Authenticated direct update of `used_count` is rejected, while POS SECURITY DEFINER checkout can increment it.

Migration:
- `supabase/migrations/20261221140000_harden_voucher_integrity.sql`

Test changes:
- `supabase/tests/transactions_postgres_fixture.sql`
- `supabase/tests/transactions_postgres.test.sql`
- `.github/workflows/transaction-postgres-check.yml` applies voucher migration `202612200002` and hardening migration `20261221140000` in order.

## Remaining considerations

- The current business timezone is fixed to Asia/Karachi because no per-business timezone setting exists yet. Add a persisted business timezone before enabling shops in other timezones.
- Voucher management remains branch-scoped. Voucher redemption is part of the atomic POS sale; it is not a separate client-side write.

**Verification gate:** the latest POS/transaction PostgreSQL, migration syntax, application test and build workflows must pass. No production migration, grant, policy, setting or business data was changed.

# Inventory server-side permission enforcement

The migration makes the database authoritative for inventory create, edit, delete/archive, and stock-adjustment permissions.

- A branch business administrator retains existing administrative access.
- For staff, when `permissions.inventory` is an object, that nested object is authoritative. Only a literal JSON boolean `true` grants the requested action.
- When the nested inventory object is absent, legacy flat grants remain a backward-compatible fallback. `adjust_stock` maps to legacy `edit`.
- An explicit nested false or missing action denies access even if the legacy flat flag is true.
- Product writes remain restricted to the existing SECURITY DEFINER RPCs; no direct client write grants are introduced.
- Product read access remains governed by existing branch-scoped RLS.

## Rollout gates
This PR is not applied to production. Merge only after CI and review. Before enabling editable staff inventory controls, deploy the matching invitation function that preserves nested grants, apply the migration in an approved window, and verify allow/deny behavior with separate staff accounts and branches.
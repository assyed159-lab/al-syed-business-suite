-- Product categories are business-wide settings and may only be changed by business admins.
drop policy if exists product_categories_member_insert on public.product_categories;
drop policy if exists product_categories_member_update on public.product_categories;
drop policy if exists product_categories_admin_insert on public.product_categories;
drop policy if exists product_categories_admin_update on public.product_categories;

create policy product_categories_admin_insert
on public.product_categories for insert to authenticated
with check (public.is_business_admin(business_id));

create policy product_categories_admin_update
on public.product_categories for update to authenticated
using (public.is_business_admin(business_id))
with check (public.is_business_admin(business_id));

drop policy if exists product_categories_admin_delete on public.product_categories;
create policy product_categories_admin_delete
on public.product_categories for delete to authenticated
using (public.is_business_admin(business_id));

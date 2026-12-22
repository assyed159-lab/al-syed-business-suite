create schema if not exists auth;
create role authenticated nologin;
grant usage on schema auth to authenticated;

create table public.test_branch_access (
  user_id uuid not null,
  business_id uuid not null,
  branch_id uuid not null,
  primary key (user_id, business_id, branch_id)
);

create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create or replace function public.has_branch_access(p_business_id uuid, p_branch_id uuid, p_permission text default null)
returns boolean language sql stable security definer set search_path=''
as $$ select exists (
  select 1 from public.test_branch_access a
  where a.user_id = auth.uid()
    and a.business_id = p_business_id
    and a.branch_id = p_branch_id
) $$;

create table public.sales (id uuid primary key, business_id uuid not null, branch_id uuid not null);
create table public.sale_items (id uuid primary key, business_id uuid not null, sale_id uuid not null);
create table public.expenses (id uuid primary key, business_id uuid not null, branch_id uuid not null);
create table public.purchases (id uuid primary key, business_id uuid not null, branch_id uuid not null);
create table public.purchase_items (id uuid primary key, business_id uuid not null, purchase_id uuid not null);
create table public.cash_ledger_entries (id uuid primary key, business_id uuid not null, branch_id uuid not null);
create table public.cash_register_transactions (id uuid primary key, business_id uuid not null, branch_id uuid not null);
create table public.sale_payments (id uuid primary key, business_id uuid not null, sale_id uuid not null);

alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.expenses enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.cash_ledger_entries enable row level security;
alter table public.cash_register_transactions enable row level security;
alter table public.sale_payments enable row level security;

-- Existing restrictive branch policies must remain in force.
create policy "Branch members can view sales" on public.sales as restrictive for select to authenticated using (public.has_branch_access(business_id, branch_id, 'view'));
create policy "Branch members can view sale items" on public.sale_items as restrictive for select to authenticated using (exists (select 1 from public.sales s where s.id=sale_items.sale_id and s.business_id=sale_items.business_id and public.has_branch_access(s.business_id,s.branch_id,'view')));
create policy "Branch members can view expenses" on public.expenses as restrictive for select to authenticated using (public.has_branch_access(business_id, branch_id, 'view'));
create policy "Branch members can view purchases" on public.purchases as restrictive for select to authenticated using (public.has_branch_access(business_id, branch_id, 'view'));
create policy "Branch members can view purchase items" on public.purchase_items as restrictive for select to authenticated using (exists (select 1 from public.purchases p where p.id=purchase_items.purchase_id and p.business_id=purchase_items.business_id and public.has_branch_access(p.business_id,p.branch_id,'view')));
create policy "Branch members can view cash ledger entries" on public.cash_ledger_entries as restrictive for select to authenticated using (public.has_branch_access(business_id, branch_id, 'view'));
create policy "Branch members can view cash register transactions" on public.cash_register_transactions as restrictive for select to authenticated using (public.has_branch_access(business_id, branch_id, 'view'));
create policy "Branch members can view sale payment ledger" on public.sale_payments as restrictive for select to authenticated using (exists (select 1 from public.sales s where s.id=sale_payments.sale_id and s.business_id=sale_payments.business_id and public.has_branch_access(s.business_id,s.branch_id,'view')));

grant select on public.sales, public.sale_items, public.expenses, public.purchases, public.purchase_items, public.cash_ledger_entries, public.cash_register_transactions, public.sale_payments to authenticated;

insert into public.test_branch_access values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');

insert into public.sales values
('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'),
('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','55555555-5555-4555-8555-555555555555');
insert into public.sale_items values
('66666666-6666-4666-8666-666666666666','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333'),
('77777777-7777-4777-8777-777777777777','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444');
insert into public.expenses values
('88888888-8888-4888-8888-888888888888','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'),
('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','55555555-5555-4555-8555-555555555555');
insert into public.purchases values
('aaaaaaaa-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'),
('bbbbbbbb-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','55555555-5555-4555-8555-555555555555');
insert into public.purchase_items values
('cccccccc-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','aaaaaaaa-1111-4111-8111-111111111111'),
('dddddddd-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','bbbbbbbb-1111-4111-8111-111111111111');
insert into public.cash_ledger_entries values
('eeeeeeee-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'),
('ffffffff-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','55555555-5555-4555-8555-555555555555');
insert into public.cash_register_transactions values
('12121212-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'),
('13131313-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','55555555-5555-4555-8555-555555555555');
insert into public.sale_payments values
('14141414-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333'),
('15151515-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444');

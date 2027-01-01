-- Seed only immediately before the staff price/discount default-deny migration.
-- Keeps this synthetic branch membership out of owner-provisioning baseline counts.
insert into public.businesses(id,name,group_id)
values ('10000000-0000-4000-8000-000000000099','Partial Permission Fixture','60000000-0000-4000-8000-000000000001');
insert into public.branches(id,business_id,name,code,is_active)
values (
  '20000000-0000-4000-8000-000000000099',
  '10000000-0000-4000-8000-000000000099',
  'Partial Permission Fixture','PARTIAL',true
);
insert into public.branch_memberships(business_id,branch_id,user_id,role,permissions)
values (
  '10000000-0000-4000-8000-000000000099',
  '20000000-0000-4000-8000-000000000099',
  '40000000-0000-4000-8000-000000000099',
  'staff',
  '{"view":true,"create":true,"edit":true,"inventory":{"adjust_stock":true},"sales":{"discount":false}}'::jsonb
);

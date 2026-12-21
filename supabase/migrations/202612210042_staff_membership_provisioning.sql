-- Staff accounts belong to one business and one or more assigned branches; they are not group managers.
drop policy if exists "Members can view business branches" on public.branches;

create or replace function public.has_active_branch_membership_for_business(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.branch_memberships bm
    join public.branches b
      on b.id=bm.branch_id
     and b.business_id=bm.business_id
    where bm.business_id=p_business_id
      and bm.user_id=auth.uid()
      and bm.is_active=true
      and b.is_active=true
  );
$function$;

revoke all on function public.has_active_branch_membership_for_business(uuid) from public,anon;
grant execute on function public.has_active_branch_membership_for_business(uuid) to authenticated;

create or replace function public.assign_branch_staff_membership(
  p_business_id uuid,
  p_branch_id uuid,
  p_user_id uuid,
  p_role text,
  p_permissions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_membership_id uuid;
  v_permissions jsonb;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Service role required for staff membership provisioning';
  end if;
  if p_business_id is null or p_branch_id is null or p_user_id is null then
    raise exception 'Business, branch and user are required';
  end if;
  if p_role not in ('admin','manager','staff') then
    raise exception 'Invalid branch role';
  end if;
  if coalesce(jsonb_typeof(p_permissions),'') <> 'object' then
    raise exception 'Permissions must be a JSON object';
  end if;
  if exists (
    select 1 from jsonb_each(p_permissions) e
    where e.key not in ('view','create','edit','delete')
       or jsonb_typeof(e.value) <> 'boolean'
  ) then
    raise exception 'Only boolean view/create/edit/delete permissions are allowed';
  end if;
  if not exists (
    select 1 from public.branches b
    where b.id=p_branch_id and b.business_id=p_business_id and b.is_active=true
  ) then
    raise exception 'Active branch not found in this business';
  end if;

  insert into public.business_members(business_id,user_id,role)
  values(p_business_id,p_user_id,'staff')
  on conflict(business_id,user_id)
  do update set role='staff'
  where public.business_members.role='staff'
  returning id into v_membership_id;

  if v_membership_id is null then
    raise exception 'This user already has an administrator membership; staff provisioning was refused';
  end if;

  v_permissions := jsonb_build_object(
    'view',coalesce((p_permissions->>'view')::boolean,false),
    'create',coalesce((p_permissions->>'create')::boolean,false),
    'edit',coalesce((p_permissions->>'edit')::boolean,false),
    'delete',coalesce((p_permissions->>'delete')::boolean,false)
  );

  insert into public.branch_memberships(
    business_id,branch_id,user_id,role,permissions,is_active,updated_at
  ) values (
    p_business_id,p_branch_id,p_user_id,p_role,v_permissions,true,now()
  )
  on conflict(branch_id,user_id)
  do update set
    business_id=excluded.business_id,
    role=excluded.role,
    permissions=excluded.permissions,
    is_active=true,
    updated_at=now();

  return jsonb_build_object(
    'success',true,
    'business_id',p_business_id,
    'branch_id',p_branch_id,
    'user_id',p_user_id,
    'business_role','staff',
    'branch_role',p_role,
    'permissions',v_permissions
  );
end;
$function$;

revoke all on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) to service_role;

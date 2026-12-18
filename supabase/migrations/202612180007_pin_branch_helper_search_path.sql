-- Al Syed Business Suite: pin the SECURITY DEFINER helper to an empty search path.
-- Every relation/function referenced by the helper is schema-qualified, so no
-- caller-controlled object can shadow an object resolved by this function.
alter function public.has_branch_access(uuid, uuid, text)
  set search_path = '';

comment on function public.has_branch_access(uuid, uuid, text) is
  'RLS authorization helper. Uses an empty search_path and schema-qualified objects; executable by authenticated users only.';

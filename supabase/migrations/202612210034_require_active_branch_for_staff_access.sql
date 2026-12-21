CREATE OR REPLACE FUNCTION public.has_branch_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_permission text DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.branches b
    WHERE b.id = p_branch_id
      AND b.business_id = p_business_id
      AND (
        public.is_business_admin(p_business_id)
        OR (
          b.is_active = true
          AND EXISTS (
            SELECT 1
            FROM public.branch_memberships bm
            WHERE bm.business_id = p_business_id
              AND bm.branch_id = p_branch_id
              AND bm.user_id = auth.uid()
              AND bm.is_active = true
              AND (
                p_permission IS NULL
                OR coalesce(bm.permissions ->> p_permission, 'false') = 'true'
              )
          )
        )
      )
  );
$function$;

REVOKE ALL ON FUNCTION public.has_branch_access(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_branch_access(uuid,uuid,text) TO authenticated;

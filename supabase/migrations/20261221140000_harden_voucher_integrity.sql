-- Voucher code integrity, server-managed usage counts and Pakistan business-date expiry.

ALTER TABLE public.vouchers
  DROP CONSTRAINT IF EXISTS vouchers_business_id_branch_id_code_key,
  DROP CONSTRAINT IF EXISTS vouchers_branch_id_fkey;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='public.vouchers'::regclass
      AND conname='vouchers_branch_business_fkey'
  ) THEN
    ALTER TABLE public.vouchers
      ADD CONSTRAINT vouchers_branch_business_fkey
      FOREIGN KEY (branch_id,business_id)
      REFERENCES public.branches(id,business_id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='public.vouchers'::regclass
      AND conname='vouchers_code_normalized_check'
  ) THEN
    ALTER TABLE public.vouchers
      ADD CONSTRAINT vouchers_code_normalized_check
      CHECK (
        code = pg_catalog.upper(pg_catalog.regexp_replace(pg_catalog.btrim(code),'[[:space:]]+','','g'))
        AND code ~ '^[A-Z0-9_-]{3,24}$'
      );
  END IF;
END
$migration$;

CREATE UNIQUE INDEX IF NOT EXISTS vouchers_business_branch_normalized_code_uidx
  ON public.vouchers (
    business_id,
    branch_id,
    pg_catalog.upper(pg_catalog.regexp_replace(pg_catalog.btrim(code),'[[:space:]]+','','g'))
  );

CREATE OR REPLACE FUNCTION public.guard_voucher_mutations()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.used_count<>0 THEN
      RAISE EXCEPTION 'Voucher used_count is managed by POS checkout';
    END IF;
    NEW.created_at := pg_catalog.now();
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.branch_id IS DISTINCT FROM OLD.branch_id THEN
    RAISE EXCEPTION 'Voucher identity and branch cannot be changed';
  END IF;
  IF NEW.used_count IS DISTINCT FROM OLD.used_count
     AND current_user NOT IN ('postgres','service_role') THEN
    RAISE EXCEPTION 'Voucher used_count is managed by POS checkout';
  END IF;
  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Voucher creation timestamp cannot be changed';
  END IF;

  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_voucher_mutations() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.guard_voucher_mutations() TO authenticated,service_role;

DROP TRIGGER IF EXISTS vouchers_guard_mutations ON public.vouchers;
CREATE TRIGGER vouchers_guard_mutations
BEFORE INSERT OR UPDATE ON public.vouchers
FOR EACH ROW EXECUTE FUNCTION public.guard_voucher_mutations();

DO $expiry$
DECLARE
  v_definition text;
  v_old text := $old$v_voucher.expires_on < current_date$old$;
  v_new text := $new$v_voucher.expires_on < (pg_catalog.now() at time zone 'Asia/Karachi')::date$new$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure
  );
  IF pg_catalog.strpos(v_definition,v_new)=0 THEN
    IF pg_catalog.strpos(v_definition,v_old)=0 THEN
      RAISE EXCEPTION 'Expected POS voucher expiry check not found; migration aborted';
    END IF;
    v_definition := pg_catalog.replace(v_definition,v_old,v_new);
    EXECUTE v_definition;
  END IF;
END
$expiry$;

REVOKE ALL ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) TO authenticated;

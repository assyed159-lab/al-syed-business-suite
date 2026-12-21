-- Prevent a POS cart from overselling when the same product appears
-- on multiple cart rows. Per-row stock checks alone are insufficient.
DO $$
DECLARE
  v_definition text;
  v_anchor text := '  v_subtotal := round(v_subtotal, 2);';
  v_insert text := $block$
  -- Validate aggregate quantity per product, not just each cart row.
  -- A cart may contain the same product on multiple rows; checking rows
  -- independently could otherwise allow the combined deduction to go below zero.
  for v_product in
    select p.id, p.name, p.quantity, sum((x.item->>'quantity')::numeric) as requested_quantity
    from jsonb_array_elements(p_payload->'items') as x(item)
    join public.products p
      on p.id=(x.item->>'product_id')::uuid
     and p.business_id=p_business_id
     and p.branch_id=v_branch_id
     and p.is_active=true
    group by p.id,p.name,p.quantity
  loop
    if v_product.quantity < v_product.requested_quantity then
      raise exception 'Insufficient combined cart quantity for product %', v_product.name;
    end if;
  end loop;

  v_subtotal := round(v_subtotal, 2);
$block$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'Insufficient combined cart quantity for product') > 0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_definition,v_anchor)=0 THEN
    RAISE EXCEPTION 'POS subtotal validation anchor not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_anchor,v_insert);
  EXECUTE v_definition;
END
$$;
REVOKE ALL ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) TO authenticated;

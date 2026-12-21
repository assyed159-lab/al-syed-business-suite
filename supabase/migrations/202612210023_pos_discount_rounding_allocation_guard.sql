-- Keep POS item discount allocations exact to the sale-level discount.
-- Rounding each item's proportional discount independently can leave a one-cent
-- (or larger, with many lines) discrepancy between SUM(sale_items.line_total)
-- and sales.total. Allocate the cumulative rounded discount instead; the last
-- line absorbs any rounding remainder deterministically.
DO $$
DECLARE
  v_definition text;
  v_decl_old text := '  v_line_profit numeric(14,2);';
  v_decl_new text := '  v_line_profit numeric(14,2);' || E'\n' ||
                     '  v_discount_cumulative numeric(14,2) := 0;' || E'\n' ||
                     '  v_discount_allocated numeric(14,2) := 0;';
  v_loop_old text := $old$
    v_line_gross := round(v_product.sale_price * v_qty, 2);
    v_line_discount := case
      when v_subtotal = 0 then 0
      else round(v_discount * v_line_gross / v_subtotal, 2)
    end;
    v_line_total := greatest(0, v_line_gross - v_line_discount);
$old$;
  v_loop_new text := $new$
    v_line_gross := round(v_product.sale_price * v_qty, 2);
    v_discount_cumulative := v_discount_cumulative + v_line_gross;
    v_line_discount := case
      when v_subtotal = 0 then 0
      else round(v_discount * v_discount_cumulative / v_subtotal, 2) - v_discount_allocated
    end;
    v_discount_allocated := v_discount_allocated + v_line_discount;
    v_line_total := greatest(0, v_line_gross - v_line_discount);
$new$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'v_discount_cumulative := v_discount_cumulative + v_line_gross') > 0 THEN
    RETURN;
  END IF;
  IF pg_catalog.strpos(v_definition, v_decl_old)=0 OR pg_catalog.strpos(v_definition,v_loop_old)=0 THEN
    RAISE EXCEPTION 'Expected POS discount allocation blocks not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_decl_old,v_decl_new);
  v_definition := pg_catalog.replace(v_definition,v_loop_old,v_loop_new);
  EXECUTE v_definition;
END
$$;
REVOKE ALL ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) TO authenticated;

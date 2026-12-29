-- Run after the disposable fixture and both POS tax migrations.
do $$
declare
  v_pos text;
  v_return text;
  v_exchange text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='business_settings' and column_name='pos_tax_enabled'
  ) then raise exception 'Business tax setting column was not added'; end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='sales' and column_name='tax_amount'
  ) then raise exception 'Sales tax amount column was not added'; end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='sale_items' and column_name='returned_tax_amount'
  ) then raise exception 'Cumulative returned tax column was not added'; end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='sales_returns' and column_name='tax_amount'
  ) then raise exception 'Sales return tax amount column was not added'; end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='sales_exchanges' and column_name='replacement_tax_amount'
  ) then raise exception 'Sales exchange tax amount columns were not added'; end if;

  v_pos := pg_catalog.pg_get_functiondef('public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure);
  v_return := pg_catalog.pg_get_functiondef('public.commit_sales_return(uuid,uuid,jsonb)'::regprocedure);
  v_exchange := pg_catalog.pg_get_functiondef('public.commit_sales_exchange(uuid,uuid,jsonb)'::regprocedure);

  if position('payment_event_keys' in v_pos)=0
     or position('payment_allocations' in v_pos)=0
     or position('Physical cash received requires a cash payment allocation' in v_pos)=0
     or position('taxable_base' in v_pos)=0
     or position('v_tax_mode=''inclusive''' in v_pos)=0 then
    raise exception 'POS sale RPC did not receive tax/split tender/replay updates';
  end if;
  if position('v_total_tax := v_total_tax+v_item_tax' in v_return)=0
     or position('returned_tax_amount=returned_tax_amount+v_item_tax' in v_return)=0
     or position('v_new_tax' in v_return)=0 then
    raise exception 'Sales return RPC did not receive cumulative tax reversal updates';
  end if;
  if position('v_return_tax:=v_return_tax+v_item_tax' in v_exchange)=0
     or position('replacement_tax_amount' in v_exchange)=0
     or position('tax_amount' in v_exchange)=0 then
    raise exception 'Sales exchange RPC did not receive tax allocation updates';
  end if;
  if position('Payment exceeds exchange amount due' in v_exchange)
       <= position('v_replacement_value:=case' in v_exchange)
     or position('Walk-in invoice cannot receive customer store credit' in v_exchange)
       <= position('v_replacement_value:=case' in v_exchange)
     or position('v_sale.remaining-v_return_value+v_replacement_value' in v_exchange)=0 then
    raise exception 'Exchange payment and credit validation must use the tax-adjusted replacement value and original due';
  end if;
end
$$;

select 'POS tax and split tender migration anchors and schema checks passed' as result;

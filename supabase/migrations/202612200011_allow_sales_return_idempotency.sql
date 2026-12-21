alter table public.business_transaction_requests
  drop constraint if exists business_transaction_requests_operation_check;

alter table public.business_transaction_requests
  add constraint business_transaction_requests_operation_check
  check (operation = any (array['pos_sale'::text,'purchase'::text,'sales_return'::text]));


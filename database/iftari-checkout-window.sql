-- Keep the original reservation logic, grants and idempotency. Stripe needs
-- at least 30 minutes remaining when its API receives the create request.
do $$
declare
  definition text := pg_get_functiondef('public.icsh_iftari_reserve(uuid,text,text,jsonb,jsonb,text[],integer,integer,integer,text,text)'::regprocedure);
  old_expr text := 'floor(extract(epoch from now()+interval ''24 hours''))';
  new_expr text := 'ceil(extract(epoch from clock_timestamp()+interval ''30 minutes 10 seconds''))';
begin
  if strpos(definition,old_expr)>0 then
    execute replace(definition,old_expr,new_expr);
  elsif strpos(definition,new_expr)=0 then
    raise exception 'Unexpected Iftari expiry expression';
  end if;
end $$;

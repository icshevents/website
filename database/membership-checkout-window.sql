-- Only the service role may consume a single-use expiry request.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists icsh_checkout_private;
revoke all on schema icsh_checkout_private from public, anon, authenticated;
create table if not exists icsh_checkout_private.requests (
 token uuid primary key default gen_random_uuid(), application_id uuid unique not null,
 checkout text not null, issued timestamptz not null default now()
);
create or replace function public.icsh_take_checkout_expiry(p_token uuid)
returns table(application_id uuid, checkout text)
language sql security definer set search_path='' as $$
 delete from icsh_checkout_private.requests r where token=p_token and issued>now()-interval '2 minutes'
 returning r.application_id,r.checkout;
$$;

-- Lock in the same order as checkout_retry. Never release a newer attempt.
create or replace function public.icsh_release_membership_checkout(p_id uuid,p_session text)
returns boolean language plpgsql security definer set search_path='' as $$
declare a public.icsh_membership_applications; p public.icsh_membership_payments;
begin
 select * into a from public.icsh_membership_applications where id=p_id and mode='live'
 and not test_data and payment_status='awaiting_payment' and application_status='received'
 and fee_pence>0 and completed_at is null and deleted_at is null for update;
 if not found or exists(select 1 from public.icsh_membership_activations where application_id=p_id) then return false; end if;
 select * into p from public.icsh_membership_payments where application_id=p_id for update;
 if found then
  if p_session is null or p.session_id is distinct from p_session or p.mode<>'live'
    or p.paid_at is not null or p.charge_id is not null or p.status not in ('expired','pending')
    or coalesce(p.attempt_started_at,p.created_at)>now()-interval '15 minutes' then return false; end if;
  -- Pending is accepted only from the service after verified Stripe expiry.
  update public.icsh_membership_payments set status='expired',updated_at=now() where application_id=p_id;
 elsif p_session is not null or a.created_at>now()-interval '15 minutes' then return false;
 end if;
 update public.icsh_membership_applications set deleted_at=now(),updated_at=now() where id=p_id;
 return true;
end $$;
revoke all on function public.icsh_take_checkout_expiry(uuid),public.icsh_release_membership_checkout(uuid,text) from public,anon,authenticated;
grant execute on function public.icsh_take_checkout_expiry(uuid),public.icsh_release_membership_checkout(uuid,text) to service_role;

create or replace function icsh_checkout_private.tick() returns void
language plpgsql security definer set search_path='' as $$
declare item record; key_id uuid;
begin
 delete from icsh_checkout_private.requests where issued<now()-interval '2 minutes';
 for item in
  select a.id,p.session_id,p.status from public.icsh_membership_applications a
  left join public.icsh_membership_payments p on p.application_id=a.id
  where a.mode='live' and not a.test_data and a.completed_at is null and a.deleted_at is null
   and a.application_status='received' and a.payment_status='awaiting_payment' and a.fee_pence>0
   and (p.application_id is null or (p.status in ('expired','pending') and p.session_id is not null
    and p.paid_at is null and p.charge_id is null and p.mode='live'))
   and coalesce(p.attempt_started_at,p.created_at,a.created_at)<=now()-interval '15 minutes'
   and not exists(select 1 from public.icsh_membership_activations x where x.application_id=a.id)
 loop
  if item.status='pending' then
   insert into icsh_checkout_private.requests(application_id,checkout) values(item.id,item.session_id)
    on conflict do nothing returning token into key_id;
   if found then
    perform net.http_post(url:='https://icsh.org.uk/api/cron/membership-checkout',
     body:=jsonb_build_object('token',key_id),timeout_milliseconds:=55000);
   end if;
  else
   perform public.icsh_release_membership_checkout(item.id,item.session_id);
  end if;
 end loop;
end $$;
revoke all on function icsh_checkout_private.tick() from public,anon,authenticated;
select cron.schedule('icsh-membership-checkout','30 seconds','select icsh_checkout_private.tick()');
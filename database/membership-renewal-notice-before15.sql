-- Extend the live reminder schedule without changing existing stage identifiers or send history.
begin;
set local lock_timeout = '5s';

alter table public.icsh_renewal_notices
 drop constraint icsh_renewal_notices_stage_check,
 add constraint icsh_renewal_notices_stage_check
 check (stage in ('before30','before15','before7','expired','after7'));

create or replace function public.icsh_renewal_notice_claim(p_contact text,p_expiry date,p_stage text,p_email text,p_claim uuid,p_test boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare x public.icsh_renewal_notices;days integer;st jsonb;
begin
 if p_claim is null or p_contact is null or p_email is null or p_expiry is null or p_stage is null or p_test is null or p_stage not in ('before30','before15','before7','expired','after7') then return null;end if;
 if p_test then
  if p_contact<>'test-admin' or p_email<>'admin@icsh.org.uk' or not exists(select 1 from public.icsh_renewal_notice_settings where id and test_enabled and test_until>now()) then return null;end if;
 else
  st:=public.icsh_renewal_notice_state(p_contact,p_email,p_expiry);
  if (st->>'enabled')::boolean is not true or (st->>'held')::boolean is not false then return null;end if;
  days:=case p_stage when 'before30' then 30 when 'before15' then 15 when 'before7' then 7 when 'expired' then 0 else -7 end;
  if p_expiry-(now() at time zone 'Europe/London')::date<>days then return null;end if;
 end if;
 insert into public.icsh_renewal_notices(contact_id,expiry_date,stage,recipient,is_test,status,claim_id)
 values(p_contact,p_expiry,p_stage,p_email,p_test,'sending',p_claim) on conflict do nothing returning * into x;
 if x.id is not null then return jsonb_build_object('id',x.id,'token',p_claim);end if;
 -- Only an explicit rate-limit rejection can be retried. An abandoned/uncertain send never reclaims.
 if p_test then return null;end if;
 select * into x from public.icsh_renewal_notices where contact_id=p_contact and expiry_date=p_expiry and stage=p_stage and not is_test for update;
 if x.status='sending' and x.claimed_at<now()-interval '10 minutes' then
  update public.icsh_renewal_notices set status='review_required',error_code='NOTICE_OUTCOME_UNKNOWN',updated_at=now() where id=x.id;return null;
 end if;
 if x.status is distinct from 'retry' or x.recipient<>p_email or x.available_at>now() or x.attempts>=3 then return null;end if;
 update public.icsh_renewal_notices set status='sending',claim_id=p_claim,claimed_at=now(),attempts=attempts+1,updated_at=now() where id=x.id;
 return jsonb_build_object('id',x.id,'token',p_claim);
end $$;
commit;

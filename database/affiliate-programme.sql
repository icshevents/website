-- Apply after the existing website database scripts. Initially disabled.
begin;
create table public.icsh_affiliate_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  public_visible boolean not null default false,
  starts_at timestamptz not null default '2027-01-01 00:00 Europe/London',
  ends_at timestamptz check (ends_at > starts_at),
  discount_rate integer not null default 1000 check (discount_rate between 1 and 9999),
  commission_rate integer not null default 1000 check (commission_rate between 0 and 10000),
  categories text[] not null default '{standard,pensioner}' check (categories <@ array['standard','pensioner'] and cardinality(categories)>0),
  renewals_eligible boolean not null default false,
  payment_day integer not null default 25 check (payment_day between 2 and 28),
  cutoff_day integer not null default 20 check (cutoff_day between 1 and 27 and cutoff_day<payment_day),
  validation_days integer not null default 14 check (validation_days between 0 and 365),
  minimum_pence integer not null default 0 check (minimum_pence between 0 and 1000000),
  notifications boolean not null default true,
  terms_version text not null default '2027-01-01-v1' check (length(terms_version) between 1 and 80),
  terms_approved boolean not null default false,
  updated_by uuid references auth.users(id), updated_at timestamptz not null default now()
);
insert into public.icsh_affiliate_settings default values;
create table public.icsh_affiliate_users (
  user_id uuid primary key references auth.users(id),
  role text not null check (role in ('administrator','finance','viewer'))
);
create table public.icsh_affiliates (
  id uuid primary key default gen_random_uuid(),
  bigin_member_id text not null unique,
  email text not null unique check (email=lower(trim(email))), full_name text not null, mobile text not null,
  status text not null default 'pending' check (status in ('pending','more_information','approved','rejected')),
  membership_active boolean not null default true, membership_expiry date, membership_checked_at timestamptz,
  terms_version text not null, terms_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(), approved_at timestamptz, rejected_at timestamptz,
  decision_by uuid references auth.users(id), reason text, archived_at timestamptz, participation_hold boolean not null default false
);
create table public.icsh_affiliate_codes (
  id uuid primary key default gen_random_uuid(), affiliate_id uuid not null references public.icsh_affiliates(id),
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{3,31}$'),
  active boolean not null default false, expires_at timestamptz, retired_at timestamptz,
  created_at timestamptz not null default now(), activated_at timestamptz, deactivated_at timestamptz,
  activated_by uuid references auth.users(id), check (retired_at is null or not active), unique(id,affiliate_id)
);
create unique index icsh_affiliate_current_code on public.icsh_affiliate_codes(affiliate_id) where retired_at is null;
create table public.icsh_affiliate_tokens (
  id uuid primary key, affiliate_id uuid references public.icsh_affiliates(id), email text not null,
  purpose text not null check (purpose in ('application','bank')),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null, used_at timestamptz, revoked_at timestamptz, created_at timestamptz not null default now(),
  check ((affiliate_id is null)=(purpose='application'))
);
create table public.icsh_affiliate_bank_details (
  id uuid primary key default gen_random_uuid(), affiliate_id uuid not null references public.icsh_affiliates(id),
  ciphertext text not null, masked_account text not null check (masked_account ~ '^[0-9]{4}$'),
  status text not null default 'submitted' check (status in ('submitted','verified','update_required')),
  submitted_at timestamptz not null default now(), verified_at timestamptz, verified_by uuid references auth.users(id),
  superseded_at timestamptz, unique(id,affiliate_id)
);
create unique index icsh_affiliate_current_bank on public.icsh_affiliate_bank_details(affiliate_id) where superseded_at is null;
create table public.icsh_affiliate_referrals (
  application_id uuid primary key references public.icsh_membership_applications(id),
  affiliate_id uuid not null references public.icsh_affiliates(id), code_id uuid not null,
  foreign key (code_id,affiliate_id) references public.icsh_affiliate_codes(id,affiliate_id),
  category text not null check (category in ('standard','pensioner')),
  original_fee integer not null check (original_fee>0), discount integer not null check (discount>0 and discount<original_fee),
  expected_pence integer generated always as (original_fee-discount) stored,
  discount_rate integer not null check (discount_rate between 1 and 9999),
  commission_rate integer not null check (commission_rate between 0 and 10000),
  validation_days integer not null check (validation_days between 0 and 365),
  created_at timestamptz not null default now(), unique(application_id,affiliate_id),
  check (discount=(original_fee::bigint*discount_rate+5000)/10000)
);
create index icsh_affiliate_referrals_affiliate on public.icsh_affiliate_referrals(affiliate_id,created_at);
create table public.icsh_affiliate_disputes (
  application_id uuid primary key references public.icsh_affiliate_referrals(application_id),
  stripe_id text not null unique check (stripe_id ~ '^dp_[A-Za-z0-9]+$'),
  outcome text not null check (outcome in ('won','lost','warning_closed','prevented')),
  amount_pence integer not null check (amount_pence>0), recorded_at timestamptz not null default now()
);
create table public.icsh_affiliate_commissions (
  application_id uuid primary key, affiliate_id uuid not null,
  foreign key (application_id,affiliate_id) references public.icsh_affiliate_referrals(application_id,affiliate_id),
  earned_pence integer not null check (earned_pence>=0), adjustment_pence integer not null default 0,
  status text not null check (status in ('unpaid','on_hold','reversed')),
  earned_at timestamptz not null, eligible_at timestamptz not null, updated_at timestamptz not null default now()
);
create table public.icsh_affiliate_batches (
  id uuid primary key default gen_random_uuid(), period date not null unique check (extract(day from period)=1),
  scheduled_date date not null, cutoff_at timestamptz not null, minimum_pence integer not null,
  status text not null default 'draft' check (status in ('draft','awaiting_approval','approved','processing','completed','partially_completed')),
  created_at timestamptz not null default now(), prepared_by uuid references auth.users(id),
  approved_at timestamptz, approved_by uuid references auth.users(id), completed_at timestamptz
);
create table public.icsh_affiliate_payments (
  id uuid primary key default gen_random_uuid(), batch_id uuid not null references public.icsh_affiliate_batches(id),
  affiliate_id uuid not null references public.icsh_affiliates(id), bank_id uuid not null,
  foreign key (bank_id,affiliate_id) references public.icsh_affiliate_bank_details(id,affiliate_id),
  amount_pence bigint not null check (amount_pence>0),
  status text not null default 'scheduled' check (status in ('scheduled','processing','paid','failed')),
  actual_date date, transfer_reference text, recorded_by uuid references auth.users(id), failure_reason text,
  created_at timestamptz not null default now(), unique(id,affiliate_id),
  check (status<>'paid' or (actual_date is not null and transfer_reference is not null and recorded_by is not null))
);
create unique index icsh_affiliate_batch_payment on public.icsh_affiliate_payments(batch_id,affiliate_id) where status<>'failed';
create unique index icsh_affiliate_bank_transfer on public.icsh_affiliate_payments(affiliate_id,lower(transfer_reference)) where status='paid';
create table public.icsh_affiliate_payment_items (
  payment_id uuid not null, application_id uuid not null, affiliate_id uuid not null, amount_pence integer not null check (amount_pence<>0),
  primary key(payment_id,application_id),
  foreign key (payment_id,affiliate_id) references public.icsh_affiliate_payments(id,affiliate_id),
  foreign key (application_id,affiliate_id) references public.icsh_affiliate_referrals(application_id,affiliate_id)
);
create index icsh_affiliate_payment_item_referral on public.icsh_affiliate_payment_items(application_id);
create table public.icsh_affiliate_audit (
  id bigint generated always as identity primary key, affiliate_id uuid references public.icsh_affiliates(id),
  actor uuid references auth.users(id), action text not null, entity_id uuid, summary text,
  created_at timestamptz not null default now()
);
create table public.icsh_affiliate_mail (
  id uuid primary key default gen_random_uuid(), event_key text not null unique,
  recipient text not null, kind text not null, context jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','sending','accepted','retry','failed','review_required','cancelled')),
  due_at timestamptz not null default now(), created_at timestamptz not null default now(), provider_id text
);
create index icsh_affiliate_mail_due on public.icsh_affiliate_mail(due_at) where status in ('pending','retry','sending');

do $block$
declare name text;
begin
  foreach name in array array['settings','users','codes','tokens','bank_details','referrals','disputes','commissions','batches','payments','payment_items','audit','mail']
  loop
    execute format('alter table public.%I enable row level security','icsh_affiliate_'||name);
    execute format('revoke all on public.%I from public,anon,authenticated','icsh_affiliate_'||name);
    execute format('grant select,insert,update,delete on public.%I to service_role','icsh_affiliate_'||name);
  end loop;
end $block$;
alter table public.icsh_affiliates enable row level security;
revoke all on public.icsh_affiliates from public,anon,authenticated;
grant select,insert,update,delete on public.icsh_affiliates to service_role;
grant usage on sequence public.icsh_affiliate_audit_id_seq to service_role;

create function public.icsh_affiliate_enqueue(p_key text,p_email text,p_kind text,p_context jsonb default '{}') returns void
language sql set search_path='' as $$
  insert into public.icsh_affiliate_mail(event_key,recipient,kind,context) values(p_key,p_email,p_kind,p_context)
  on conflict(event_key) do nothing;
$$;

-- Keep the saved quote and its attribution in the same transaction as the existing application.
create function public.icsh_affiliate_save_membership(p_id uuid,p_request_hash text,p_capability_hash text,p_answers jsonb,
  p_category text,p_fee_pence integer,p_payment_status text,p_mode text) returns jsonb
language plpgsql set search_path='' as $$
declare q jsonb:=p_answers->'referral'; saved jsonb; s public.icsh_affiliate_settings; c public.icsh_affiliate_codes; a public.icsh_affiliates; original integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('affiliate-membership:'||p_id::text,0));
  if exists(select 1 from public.icsh_affiliate_referrals where application_id=p_id) then
    return public.icsh_membership_application_save(p_id,p_request_hash,p_capability_hash,p_answers,p_category,p_fee_pence,p_payment_status,p_mode);
  end if;
  select * into s from public.icsh_affiliate_settings where id for share;
  select * into a from public.icsh_affiliates where id=(q->>'affiliateId')::uuid for share;
  select * into c from public.icsh_affiliate_codes where id=(q->>'codeId')::uuid for share;
  original:=case p_category when 'standard' then 2000 when 'pensioner' then 1500 else 0 end;
  if q is null or s.enabled is not true or s.terms_approved is not true or now()<s.starts_at or now()>=s.ends_at
    or a.id is null or a.status<>'approved' or a.archived_at is not null or a.participation_hold or not a.membership_active
    or lower(p_answers->>'email')=a.email or c.id is null or c.affiliate_id<>a.id or not c.active or now()>=c.expires_at
    or ((p_answers->>'kind') is distinct from 'new' and not(s.renewals_eligible and p_answers->>'kind'='renewal'))
    or not(p_category=any(s.categories)) or original=0 or (q->>'originalFee')::integer is distinct from original
    or (q->>'discountRate')::integer is distinct from s.discount_rate or (q->>'commissionRate')::integer is distinct from s.commission_rate
    or (q->>'validationDays')::integer is distinct from s.validation_days
    or (q->>'discount')::integer is distinct from ((original::bigint*s.discount_rate+5000)/10000)::integer
    or p_fee_pence is distinct from original-(q->>'discount')::integer or p_fee_pence<=0 then
    raise exception using errcode='P2100',message='Referral quote unavailable';
  end if;
  saved:=public.icsh_membership_application_save(p_id,p_request_hash,p_capability_hash,p_answers,p_category,p_fee_pence,p_payment_status,p_mode);
  if not (saved->>'created')::boolean then raise exception using errcode='23505',message='Membership request conflict';end if;
  insert into public.icsh_affiliate_referrals(application_id,affiliate_id,code_id,category,original_fee,discount,discount_rate,commission_rate,validation_days)
    values(p_id,a.id,c.id,p_category,original,(q->>'discount')::integer,s.discount_rate,s.commission_rate,s.validation_days);
  return saved;
end $$;

alter table public.icsh_membership_payments drop constraint icsh_membership_payments_amount_check;
alter table public.icsh_membership_payments add constraint icsh_membership_payments_amount_check check(amount between 1 and 2000);
create function public.icsh_affiliate_payment_amount_guard() returns trigger language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.icsh_membership_applications a where a.id=new.application_id and a.fee_pence=new.amount
    and a.mode=new.mode and (a.category='standard' and new.amount=2000 or a.category='pensioner' and new.amount=1500
      or new.amount=100 and a.answers->'referral' is null
      or exists(select 1 from public.icsh_affiliate_referrals r where r.application_id=a.id and r.expected_pence=new.amount))) then
    raise exception using errcode='22023',message='Payment amount does not match the membership';
  end if;
  return new;
end $$;
create trigger icsh_affiliate_payment_amount_guard before insert or update of amount,application_id,mode on public.icsh_membership_payments
for each row execute function public.icsh_affiliate_payment_amount_guard();

create or replace function public.icsh_membership_payment_prepare(p_application_id uuid,p_account_id text,p_mode text) returns jsonb
language plpgsql set search_path='' as $$
declare a public.icsh_membership_applications;p public.icsh_membership_payments;
begin
 select * into a from public.icsh_membership_applications where id=p_application_id for update;
 if a.id is null or a.deleted_at is not null or a.mode is distinct from p_mode or a.currency<>'GBP' or a.payment_status<>'awaiting_payment' or not(
   (a.category='standard' and a.fee_pence=2000) or (a.category='pensioner' and a.fee_pence=1500) or
   (a.mode='live' and not a.test_data and a.category in ('standard','pensioner') and a.fee_pence=100 and lower(btrim(a.answers->>'email'))='events.icsh@gmail.com') or
   exists(select 1 from public.icsh_affiliate_referrals r where r.application_id=a.id and r.expected_pence=a.fee_pence)
 ) then raise exception using errcode='22023',message='Invalid payment application';end if;
 insert into public.icsh_membership_payments(application_id,account_id,mode,amount)
  values(a.id,p_account_id,p_mode,a.fee_pence) on conflict(application_id) do nothing;
 select * into p from public.icsh_membership_payments where application_id=a.id;
 if p.account_id is distinct from p_account_id or p.mode is distinct from p_mode or p.amount<>a.fee_pence then
  raise exception using errcode='40001',message='Payment configuration changed';end if;
 return to_jsonb(p);
end $$;

-- The existing verified Stripe and Bigin writes are the sources of truth.
-- Triggers run atomically, including when the existing activation job recovers an interrupted sync.
create function public.icsh_affiliate_reconcile() returns trigger language plpgsql set search_path='' as $$
declare r public.icsh_affiliate_referrals; p public.icsh_membership_payments; a public.icsh_membership_activations;
  previous public.icsh_affiliate_commissions; dispute public.icsh_affiliate_disputes; amount integer; next_status text; recipient text;
begin
  select * into r from public.icsh_affiliate_referrals where application_id=new.application_id;
  if r.application_id is null then return new;end if;
  select * into p from public.icsh_membership_payments where application_id=r.application_id;
  select * into a from public.icsh_membership_activations where application_id=r.application_id;
  if p.paid_at is null or p.amount<>r.expected_pence or p.currency<>'gbp' or p.mode<>'live'
    or a.status is distinct from 'active' or a.activation_kind<>'paid' or a.contact_id is null
    or a.payment_intent_id is distinct from p.payment_intent_id or a.account_id is distinct from p.account_id then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('affiliate-finance',0));
  select * into dispute from public.icsh_affiliate_disputes where application_id=r.application_id;
  amount:=greatest(0,p.amount-p.refunded_amount-case when dispute.outcome='lost' then dispute.amount_pence else 0 end);
  next_status:=case when p.status='refunded' or amount=0 then 'reversed'
    when p.status='disputed' and dispute.application_id is null then 'on_hold' else 'unpaid' end;
  amount:=((amount::bigint*r.commission_rate+5000)/10000)::integer;
  select * into previous from public.icsh_affiliate_commissions where application_id=r.application_id;
  if previous.application_id is not null and previous.earned_pence=amount and previous.status=next_status then return new;end if;
  insert into public.icsh_affiliate_commissions(application_id,affiliate_id,earned_pence,status,earned_at,eligible_at)
  values(r.application_id,r.affiliate_id,amount,next_status,a.activated_at,greatest(a.activated_at,p.paid_at+make_interval(days=>r.validation_days)))
  on conflict(application_id) do update set earned_pence=excluded.earned_pence,status=excluded.status,updated_at=now();
  insert into public.icsh_affiliate_audit(affiliate_id,action,entity_id,summary) values(r.affiliate_id,'commission.'||next_status,r.application_id,amount::text);
  if next_status='unpaid' then
    select email into recipient from public.icsh_affiliates where id=r.affiliate_id;
    perform public.icsh_affiliate_enqueue('referral:'||r.application_id,recipient,'referral',jsonb_build_object('amount',amount));
  end if;
  return new;
end $$;
create trigger icsh_affiliate_payment_reconcile after update of status,refunded_amount on public.icsh_membership_payments
for each row execute function public.icsh_affiliate_reconcile();
create trigger icsh_affiliate_activation_reconcile after update of status,activated_at on public.icsh_membership_activations
for each row execute function public.icsh_affiliate_reconcile();

create trigger icsh_affiliate_dispute_reconcile after insert on public.icsh_affiliate_disputes
for each row execute function public.icsh_affiliate_reconcile();

create function public.icsh_affiliate_record_dispute(p_id uuid,p_dispute text,p_intent text,p_charge text,p_outcome text,p_amount integer) returns void
language plpgsql set search_path='' as $$
declare payment public.icsh_membership_payments;
begin
  select * into payment from public.icsh_membership_payments where application_id=p_id for update;
  if not exists(select 1 from public.icsh_affiliate_referrals where application_id=p_id) then return;end if;
  if payment.paid_at is null or payment.payment_intent_id is distinct from p_intent or payment.charge_id is distinct from p_charge
    or p_amount is null or p_amount>payment.amount then raise exception using errcode='22023',message='Dispute evidence does not match payment';end if;
  insert into public.icsh_affiliate_disputes(application_id,stripe_id,outcome,amount_pence) values(p_id,p_dispute,p_outcome,p_amount)
    on conflict(application_id) do nothing;
  if not found and not exists(select 1 from public.icsh_affiliate_disputes d where d.application_id=p_id and d.stripe_id=p_dispute and d.outcome=p_outcome and d.amount_pence=p_amount) then
    raise exception using errcode='40001',message='Conflicting final dispute evidence';
  end if;
end $$;

create function public.icsh_affiliate_application(p_token uuid,p_hash text,p_member text,p_email text,p_name text,p_mobile text,p_expiry date,p_terms text) returns text
language plpgsql set search_path='' as $$
declare t public.icsh_affiliate_tokens; a public.icsh_affiliates; s public.icsh_affiliate_settings;
begin
  select * into s from public.icsh_affiliate_settings where id for share;
  if not(s.enabled and s.public_visible and s.terms_approved and s.terms_version=p_terms and now()>=s.starts_at and (s.ends_at is null or now()<s.ends_at)) then return 'unavailable';end if;
  select * into t from public.icsh_affiliate_tokens where id=p_token and token_hash=p_hash and email=p_email and purpose='application' for update;
  if t.id is null or t.revoked_at is not null or t.used_at is not null or t.expires_at<=now() then return 'invalid';end if;
  update public.icsh_affiliate_tokens set used_at=now() where id=t.id;
  insert into public.icsh_affiliates(bigin_member_id,email,full_name,mobile,membership_expiry,terms_version)
  values(p_member,p_email,p_name,p_mobile,p_expiry,p_terms) on conflict do nothing returning * into a;
  if a.id is null then
    select * into a from public.icsh_affiliates where bigin_member_id=p_member and email=p_email;
    return coalesce(a.status,'contact_team');
  end if;
  insert into public.icsh_affiliate_audit(affiliate_id,action,entity_id) values(a.id,'application.submitted',a.id);
  perform public.icsh_affiliate_enqueue('application:'||a.id,p_email,'application');
  perform public.icsh_affiliate_enqueue('new:'||a.id,'events@icsh.org.uk','new_application');
  return 'pending';
end $$;

create function public.icsh_affiliate_issue_token(p_id uuid,p_hash text,p_email text,p_affiliate uuid default null,p_notify boolean default true) returns void
language plpgsql set search_path='' as $$
declare token_purpose text:=case when p_affiliate is null then 'application' else 'bank' end;
begin
  if p_affiliate is not null and not exists(select 1 from public.icsh_affiliates a where a.id=p_affiliate and a.email=p_email and a.status='approved' and a.archived_at is null for update) then
    raise exception using errcode='22023',message='Affiliate is unavailable';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('affiliate-token:'||p_email||':'||token_purpose,0));
  delete from public.icsh_affiliate_tokens where expires_at<now()-interval '90 days' and purpose='application';
  update public.icsh_affiliate_tokens set revoked_at=now() where email=p_email and icsh_affiliate_tokens.purpose=token_purpose and used_at is null and revoked_at is null;
  insert into public.icsh_affiliate_tokens(id,affiliate_id,email,purpose,token_hash,expires_at)
    values(p_id,p_affiliate,p_email,token_purpose,p_hash,now()+case token_purpose when 'bank' then interval '48 hours' else interval '20 minutes' end);
  if p_notify then
    perform public.icsh_affiliate_enqueue(token_purpose||':'||p_id,p_email,case token_purpose when 'bank' then 'bank_request' else 'verify_email' end,jsonb_build_object('tokenId',p_id));
  end if;
end $$;

create function public.icsh_affiliate_submit_bank(p_id uuid,p_hash text,p_email text,p_ciphertext text,p_mask text) returns boolean
language plpgsql set search_path='' as $$
declare t public.icsh_affiliate_tokens; a public.icsh_affiliates; saved uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('affiliate-finance',0));
  select * into t from public.icsh_affiliate_tokens where id=p_id and token_hash=p_hash and email=p_email and purpose='bank';
  if t.id is null then return false;end if;
  select * into a from public.icsh_affiliates where id=t.affiliate_id and status='approved' and archived_at is null and email=p_email for update;
  if a.id is null then return false;end if;
  update public.icsh_affiliate_tokens set used_at=now() where id=t.id and used_at is null and revoked_at is null and expires_at>now();
  if not found then return false;end if;
  update public.icsh_affiliate_bank_details set superseded_at=now() where affiliate_id=a.id and superseded_at is null;
  insert into public.icsh_affiliate_bank_details(affiliate_id,ciphertext,masked_account) values(a.id,p_ciphertext,p_mask) returning id into saved;
  insert into public.icsh_affiliate_audit(affiliate_id,action,entity_id) values(a.id,'bank.submitted',saved);
  perform public.icsh_affiliate_enqueue('bank-received:'||saved,p_email,'bank_received');
  return true;
end $$;

create function public.icsh_affiliate_manage(p_actor uuid,p_id uuid,p_action text,p_data jsonb) returns void
language plpgsql set search_path='' as $$
declare a public.icsh_affiliates; c public.icsh_affiliate_codes; target uuid; event_id uuid:=gen_random_uuid(); note text:=left(p_data->>'note',2000);
begin
  if not exists(select 1 from public.icsh_affiliate_users where user_id=p_actor and role=case when p_action in ('verify_bank','require_bank_update') then 'finance' else 'administrator' end) then
    raise exception using errcode='42501',message='Affiliate permission required';
  end if;
  if p_action in ('verify_bank','require_bank_update') then perform pg_advisory_xact_lock(hashtextextended('affiliate-finance',0));end if;
  select * into a from public.icsh_affiliates where id=p_id for update;
  if a.id is null or a.archived_at is not null then raise exception using errcode='22023',message='Affiliate is unavailable';end if;
  select * into c from public.icsh_affiliate_codes where affiliate_id=p_id and retired_at is null for update;
  if p_action in ('approve','reject','more_information') then
    if a.status not in ('pending','more_information') then raise exception using errcode='22023',message='Decision already recorded';end if;
    if p_action='approve' then
      if a.participation_hold or (p_data->>'active')::boolean is not true then raise exception using errcode='22023',message='Membership eligibility required';end if;
      update public.icsh_affiliates set status='approved',approved_at=now(),decision_by=p_actor,membership_active=true,membership_expiry=(p_data->>'expiry')::date where id=p_id;
      insert into public.icsh_affiliate_codes(affiliate_id,code) values(p_id,p_data->>'code') returning id into target;
      perform public.icsh_affiliate_issue_token((p_data->>'tokenId')::uuid,p_data->>'tokenHash',a.email,a.id,false);
      perform public.icsh_affiliate_enqueue('approved:'||p_id,a.email,'approved',jsonb_build_object('code',p_data->>'code','tokenId',p_data->>'tokenId'));
    else
      update public.icsh_affiliates set status=case p_action when 'reject' then 'rejected' else 'more_information' end,
        rejected_at=case when p_action='reject' then now() end,decision_by=p_actor,reason=note where id=p_id;
      perform public.icsh_affiliate_enqueue(p_action||':'||event_id,a.email,p_action,jsonb_build_object('message',left(p_data->>'message',1000)));
    end if;
  elsif p_action in ('activate','deactivate','regenerate','resend','expiry') then
    if a.status<>'approved' or c.id is null then raise exception using errcode='22023',message='Approved affiliate required';end if;
    target:=c.id;
    if p_action='activate' then
      if a.participation_hold or (p_data->>'active')::boolean is not true or c.expires_at<=now() then raise exception using errcode='22023',message='Code cannot be activated';end if;
      if c.active then return;end if;
      update public.icsh_affiliates set membership_active=true,membership_expiry=(p_data->>'expiry')::date where id=p_id;
      update public.icsh_affiliate_codes set active=true,activated_at=now(),activated_by=p_actor where id=c.id;
      perform public.icsh_affiliate_enqueue('activated:'||event_id,a.email,'activated',jsonb_build_object('code',c.code));
    elsif p_action='regenerate' then
      update public.icsh_affiliate_codes set active=false,deactivated_at=now(),retired_at=now() where id=c.id;
      insert into public.icsh_affiliate_codes(affiliate_id,code) values(a.id,p_data->>'code') returning id into target;
      perform public.icsh_affiliate_enqueue('replaced:'||target,a.email,'approved',jsonb_build_object('code',p_data->>'code'));
    elsif p_action='deactivate' then
      if not c.active then return;end if;
      update public.icsh_affiliate_codes set active=false,deactivated_at=now() where id=c.id;
      perform public.icsh_affiliate_enqueue('suspended:'||event_id,a.email,'suspended');
    elsif p_action='expiry' then
      update public.icsh_affiliate_codes set expires_at=(p_data->>'expiresAt')::timestamptz where id=c.id;
    else
      perform public.icsh_affiliate_enqueue('resend:'||event_id,a.email,case when c.active then 'activated' else 'approved' end,jsonb_build_object('code',c.code));
    end if;
  elsif p_action in ('verify_bank','require_bank_update') then
    update public.icsh_affiliate_bank_details set status=case p_action when 'verify_bank' then 'verified' else 'update_required' end,
      verified_at=case when p_action='verify_bank' then now() end,verified_by=case when p_action='verify_bank' then p_actor end
    where affiliate_id=a.id and id=(p_data->>'bankId')::uuid and superseded_at is null returning id into target;
    if target is null then raise exception using errcode='22023',message='Bank details changed, reload before verifying';end if;
  elsif p_action in ('archive','restrict','unrestrict') then
    update public.icsh_affiliates set archived_at=case when p_action='archive' then now() end,participation_hold=p_action<>'unrestrict' where id=a.id;
    if p_action<>'unrestrict' and c.active then
      update public.icsh_affiliate_codes set active=false,deactivated_at=now() where id=c.id;
      perform public.icsh_affiliate_enqueue('suspended:'||event_id,a.email,'suspended');
    end if;
  elsif p_action='refresh_membership' then
    if a.membership_active is distinct from (p_data->>'active')::boolean or a.membership_expiry is distinct from (p_data->>'expiry')::date then
      update public.icsh_affiliates set membership_active=(p_data->>'active')::boolean,membership_expiry=(p_data->>'expiry')::date where id=a.id;
      if not (p_data->>'active')::boolean and c.active then
        update public.icsh_affiliate_codes set active=false,deactivated_at=now() where id=c.id;
        perform public.icsh_affiliate_enqueue('suspended:'||event_id,a.email,'suspended');
      end if;
    else return;end if;
  elsif p_action='edit_contact' then
    if length(trim(p_data->>'name')) not between 1 and 160 or length(trim(p_data->>'mobile')) not between 7 and 25 then raise exception using errcode='22023',message='Enter a name and contact number';end if;
    update public.icsh_affiliates set full_name=trim(p_data->>'name'),mobile=trim(p_data->>'mobile') where id=a.id;
  elsif p_action='request_bank' then
    perform public.icsh_affiliate_issue_token((p_data->>'tokenId')::uuid,p_data->>'tokenHash',a.email,a.id);
  elsif p_action<>'note' then
    raise exception using errcode='22023',message='Unsupported affiliate action';
  end if;
  insert into public.icsh_affiliate_audit(affiliate_id,actor,action,entity_id,summary) values(a.id,p_actor,p_action,coalesce(target,a.id),note);
end $$;

create function public.icsh_affiliate_balances(p_cutoff timestamptz)
returns table(application_id uuid, affiliate_id uuid, amount integer)
language sql stable set search_path='' as $$
  with allocated as (
    select i.application_id,sum(i.amount_pence)::integer committed
    from public.icsh_affiliate_payment_items i join public.icsh_affiliate_payments p on p.id=i.payment_id
    where p.status in ('paid','processing','scheduled') group by i.application_id
  )
  select c.application_id,c.affiliate_id,
    greatest(0,case when c.status='reversed' then 0 else c.earned_pence+c.adjustment_pence end)-coalesce(a.committed,0)
  from public.icsh_affiliate_commissions c left join allocated a using(application_id)
  where c.eligible_at < p_cutoff and c.status<>'on_hold';
$$;

create function public.icsh_affiliate_finance(p_actor uuid,p_id uuid,p_action text,p_data jsonb) returns uuid
language plpgsql set search_path='' as $$
declare s public.icsh_affiliate_settings; b public.icsh_affiliate_batches; p public.icsh_affiliate_payments;
  bank public.icsh_affiliate_bank_details; batch_period date; p_date date; p_reference text; result uuid;
  valid_items boolean; commission public.icsh_affiliate_commissions;
begin
  if not exists(select 1 from public.icsh_affiliate_users where user_id=p_actor and role='finance') then raise exception using errcode='42501',message='Finance permission required';end if;
  perform pg_advisory_xact_lock(hashtextextended('affiliate-finance',0));
  if p_action='adjust' then
    select * into commission from public.icsh_affiliate_commissions where application_id=p_id for update;
    if commission.application_id is null or length(trim(coalesce(p_data->>'note','')))<4 or abs((p_data->>'amount')::bigint)>1000000 then raise exception using errcode='22023',message='Adjustment and reason required';end if;
    update public.icsh_affiliate_commissions set adjustment_pence=(p_data->>'amount')::integer,updated_at=now() where application_id=p_id;
    insert into public.icsh_affiliate_audit(affiliate_id,actor,action,entity_id,summary) values(commission.affiliate_id,p_actor,p_action,p_id,(p_data->>'amount')||' pence. '||left(p_data->>'note',1000));
    return p_id;
  end if;
  if p_action='prepare' then
    select * into s from public.icsh_affiliate_settings where id;
    batch_period:=(p_data->>'period')::date;
    if batch_period is null or extract(day from batch_period)<>1 or batch_period>date_trunc('month',now() at time zone 'Europe/London')::date then raise exception using errcode='22023',message='Choose a current or past payment month';end if;
    insert into public.icsh_affiliate_batches(period,scheduled_date,cutoff_at,minimum_pence,prepared_by)
    values(batch_period,batch_period+s.payment_day-1,((batch_period+s.cutoff_day)::timestamp at time zone 'Europe/London'),s.minimum_pence,p_actor)
    on conflict on constraint icsh_affiliate_batches_period_key do nothing;
    select * into b from public.icsh_affiliate_batches x where x.period=batch_period;
    if now()<b.cutoff_at or b.status not in ('draft','awaiting_approval') then raise exception using errcode='22023',message='Batch unavailable until after cut-off or is already approved';end if;
    update public.icsh_affiliate_payments set status='failed',failure_reason='Replaced during batch preparation' where batch_id=b.id and status='scheduled';
    with entries as materialized (select * from public.icsh_affiliate_balances(b.cutoff_at) where amount<>0),
    scheduled as (
      insert into public.icsh_affiliate_payments(batch_id,affiliate_id,bank_id,amount_pence)
      select b.id,e.affiliate_id,k.id,sum(e.amount) from entries e
      join public.icsh_affiliate_bank_details k on k.affiliate_id=e.affiliate_id and k.superseded_at is null and k.status='verified'
      group by e.affiliate_id,k.id having sum(e.amount)>0 and sum(e.amount)>=b.minimum_pence returning id,affiliate_id
    )
    insert into public.icsh_affiliate_payment_items(payment_id,application_id,affiliate_id,amount_pence)
    select x.id,e.application_id,e.affiliate_id,e.amount from scheduled x join entries e using(affiliate_id);
    perform public.icsh_affiliate_enqueue('batch:'||b.id,'events@icsh.org.uk','batch',jsonb_build_object('period',b.period));
    result:=b.id;
  elsif p_action in ('submit_batch','approve_batch') then
    update public.icsh_affiliate_batches set status=case when p_action='submit_batch' then 'awaiting_approval' else 'approved' end,
      approved_by=case when p_action='approve_batch' then p_actor end,approved_at=case when p_action='approve_batch' then now() end
    where id=p_id and status=case when p_action='submit_batch' then 'draft' else 'awaiting_approval' end
      and exists(select 1 from public.icsh_affiliate_payments where batch_id=p_id and status='scheduled') returning id into result;
  else
    select * into p from public.icsh_affiliate_payments where id=p_id for update;
    select * into b from public.icsh_affiliate_batches where id=p.batch_id;
    if p.id is null or b.status not in ('approved','processing','partially_completed','completed') then raise exception using errcode='22023',message='Approved payment required';end if;
    if p_action='start_transfer' and p.status='scheduled' then
      select * into bank from public.icsh_affiliate_bank_details where id=p.bank_id and superseded_at is null and status='verified';
      select not exists(select 1 from public.icsh_affiliate_payment_items i
        left join public.icsh_affiliate_balances(b.cutoff_at) x using(application_id)
        where i.payment_id=p_id and (x.application_id is null or x.amount<>0)) into valid_items;
      if bank.id is null or not valid_items then raise exception using errcode='22023',message='Bank details or commission changed. Release this transfer for the next batch';end if;
      update public.icsh_affiliate_payments set status='processing' where id=p_id;
    elsif p_action='confirm_transfer' and p.status='processing' then
      p_date:=(p_data->>'actualDate')::date;p_reference:=trim(p_data->>'reference');
      if p_date is null or p_date<b.period or p_date>(now() at time zone 'Europe/London')::date or length(p_reference) not between 1 and 100 then raise exception using errcode='22023',message='Enter the confirmed transfer date and reference';end if;
      update public.icsh_affiliate_payments set status='paid',actual_date=p_date,transfer_reference=p_reference,recorded_by=p_actor where id=p_id;
      perform public.icsh_affiliate_enqueue('payment:'||p_id,(select email from public.icsh_affiliates where id=p.affiliate_id),'payment',jsonb_build_object('amount',p.amount_pence,'date',p_date));
    elsif p_action='fail_transfer' and p.status in ('scheduled','processing') then
      if length(trim(coalesce(p_data->>'note','')))<4 then raise exception using errcode='22023',message='Record why the transfer was not made';end if;
      update public.icsh_affiliate_payments set status='failed',failure_reason=left(p_data->>'note',1000),recorded_by=p_actor where id=p_id;
    else raise exception using errcode='22023',message='Payment status has changed';end if;
    update public.icsh_affiliate_batches set
      status=case when exists(select 1 from public.icsh_affiliate_payments where batch_id=b.id and status in ('processing','scheduled')) then 'processing'
        when exists(select 1 from public.icsh_affiliate_payments where batch_id=b.id and status='failed' and failure_reason<>'Replaced during batch preparation') then 'partially_completed' else 'completed' end,
      completed_at=case when not exists(select 1 from public.icsh_affiliate_payments where batch_id=b.id and status in ('processing','scheduled')) then now() end
    where id=b.id;
    result:=p_id;
  end if;
  if result is null then raise exception using errcode='22023',message='Batch status has changed or has no payable commissions';end if;
  insert into public.icsh_affiliate_audit(affiliate_id,actor,action,entity_id) values(p.affiliate_id,p_actor,p_action,result);
  return result;
end $$;

create function public.icsh_affiliate_claim_mail(p_limit integer) returns setof public.icsh_affiliate_mail
language plpgsql set search_path='' as $$
begin
  update public.icsh_affiliate_mail set status='review_required' where status='sending' and due_at<=now();
  return query with target as (
    select m.id from public.icsh_affiliate_mail m where m.status in ('pending','retry') and m.due_at<=now()
    order by m.due_at limit least(greatest(p_limit,0),30) for update skip locked
  ) update public.icsh_affiliate_mail m set status='sending',due_at=now()+interval '10 minutes'
    from target where m.id=target.id returning m.*;
end $$;

create function public.icsh_affiliate_refresh(p_id uuid,p_active boolean,p_expiry date) returns void
language plpgsql set search_path='' as $$
declare a public.icsh_affiliates; c uuid;
begin
  select * into a from public.icsh_affiliates where id=p_id and status='approved' and archived_at is null for update;
  if a.id is null then return;end if;
  update public.icsh_affiliates set membership_active=p_active,membership_expiry=p_expiry,membership_checked_at=now() where id=a.id;
  if a.membership_active is distinct from p_active then
    insert into public.icsh_affiliate_audit(affiliate_id,action,entity_id) values(a.id,case when p_active then 'membership.active' else 'membership.inactive' end,a.id);
  end if;
  if not p_active then
    update public.icsh_affiliate_codes set active=false,deactivated_at=now() where affiliate_id=a.id and active returning id into c;
    if c is not null then perform public.icsh_affiliate_enqueue('suspended:'||gen_random_uuid(),a.email,'suspended');end if;
  end if;
end $$;

create function public.icsh_affiliate_reminders() returns void
language plpgsql set search_path='' as $$
declare r record; month text:=to_char(now() at time zone 'Europe/London','YYYY-MM');
begin
  for r in
    select a.id,a.email from public.icsh_affiliate_balances(now()) b join public.icsh_affiliates a on a.id=b.affiliate_id
      where not exists(select 1 from public.icsh_affiliate_bank_details k where k.affiliate_id=a.id and k.superseded_at is null and k.status='verified')
      group by a.id having sum(b.amount)>0
  loop
    perform public.icsh_affiliate_enqueue('bank-reminder:'||month||':'||r.id,r.email,'bank_reminder');
  end loop;
end $$;

create function public.icsh_affiliate_save_settings(p_actor uuid,p_settings jsonb,p_version timestamptz) returns void
language plpgsql set search_path='' as $$
declare prior public.icsh_affiliate_settings; updated public.icsh_affiliate_settings;
begin
  if not exists(select 1 from public.icsh_affiliate_users where user_id=p_actor and role='finance') then raise exception using errcode='42501',message='Finance permission required';end if;
  select * into prior from public.icsh_affiliate_settings where id for update;
  if prior.updated_at is distinct from p_version then raise exception using errcode='22023',message='Settings changed. Reload and make the change again';end if;
  updated:=jsonb_populate_record(prior,p_settings);
  if updated.starts_at<'2027-01-01T00:00Z' or (updated.enabled and not updated.terms_approved) then
    raise exception using errcode='22023',message='Review launch date and terms approval';end if;
  update public.icsh_affiliate_settings set enabled=updated.enabled,public_visible=updated.public_visible,starts_at=updated.starts_at,ends_at=updated.ends_at,
    discount_rate=updated.discount_rate,commission_rate=updated.commission_rate,categories=updated.categories,renewals_eligible=updated.renewals_eligible,
    validation_days=updated.validation_days,payment_day=updated.payment_day,cutoff_day=updated.cutoff_day,minimum_pence=updated.minimum_pence,
    notifications=updated.notifications,terms_version=updated.terms_version,terms_approved=updated.terms_approved,updated_by=p_actor,updated_at=now() where id;
  insert into public.icsh_affiliate_audit(actor,action,summary) values(p_actor,'settings.updated',p_settings::text);
end $$;

create view public.icsh_affiliate_referral_report with (security_invoker=true) as
select r.application_id,r.affiliate_id,r.code_id,r.category,r.original_fee,r.discount,r.expected_pence,r.commission_rate,r.created_at,
  concat_ws(' ',a.answers->>'firstName',a.answers->>'lastName') as member_name,
  x.contact_id as referred_member_id,x.start_date as joining_date,x.activated_at,
  p.payment_intent_id,case when p.status='disputed' and d.outcome is not null then 'dispute_'||d.outcome else p.status end as payment_status,p.paid_at,
  case when p.paid_at is not null then p.amount else 0 end as received_pence,least(coalesce(p.amount,0),coalesce(p.refunded_amount,0)+case when d.outcome='lost' then d.amount_pence else 0 end) as refunded_pence,
  c.earned_pence,coalesce(c.adjustment_pence,0) as adjustment_pence,c.eligible_at,c.updated_at as commission_updated_at,coalesce(alloc.paid,0) as paid_pence,
  coalesce(alloc.scheduled,0) as scheduled_pence,alloc.payment_date,alloc.batch_period,
  (x.status='active' and c.status='unpaid' and (p.status in('paid','partially_refunded') or d.outcome is not null)) is true as qualified,
  case when c.status='reversed' then 'reversed' when c.status='on_hold' then 'on_hold'
    when c.application_id is null then case when p.status='paid' then 'pending_verification' else 'ineligible' end
    when coalesce(alloc.scheduled,0)>0 then 'scheduled_for_payment'
    when coalesce(alloc.paid,0)>0 and alloc.paid>=c.earned_pence+c.adjustment_pence then 'paid' else 'unpaid' end as commission_status
from public.icsh_affiliate_referrals r
join public.icsh_membership_applications a on a.id=r.application_id
left join public.icsh_membership_payments p on p.application_id=r.application_id
left join public.icsh_membership_activations x on x.application_id=r.application_id
left join public.icsh_affiliate_commissions c on c.application_id=r.application_id
left join public.icsh_affiliate_disputes d on d.application_id=r.application_id
left join lateral (
  select sum(i.amount_pence) filter(where t.status='paid') paid,
    sum(i.amount_pence) filter(where t.status in('scheduled','processing')) scheduled,
    max(t.actual_date) filter(where t.status='paid' and i.amount_pence>0) payment_date,
    max(b.period) filter(where t.status='paid' and i.amount_pence>0) batch_period
  from public.icsh_affiliate_payment_items i join public.icsh_affiliate_payments t on t.id=i.payment_id
  join public.icsh_affiliate_batches b on b.id=t.batch_id where i.application_id=r.application_id
) alloc on true;

create view public.icsh_affiliate_directory with (security_invoker=true) as
select a.*,c.code,c.active and (c.expires_at is null or c.expires_at>now()) as code_active,c.expires_at,c.id as code_id,
  b.masked_account,b.id as bank_id,
  coalesce(b.status,case when exists(select 1 from public.icsh_affiliate_tokens t where t.affiliate_id=a.id and t.purpose='bank') then 'awaiting_submission' else 'not_requested' end) bank_status,
  coalesce(t.referrals,0) referrals,coalesce(t.earned,0) earned,coalesce(t.paid,0) paid,coalesce(t.outstanding,0) outstanding
from public.icsh_affiliates a
left join public.icsh_affiliate_codes c on c.affiliate_id=a.id and c.retired_at is null
left join public.icsh_affiliate_bank_details b on b.affiliate_id=a.id and b.superseded_at is null
left join lateral (
  select count(*) filter(where r.qualified) referrals,
    sum(greatest(0,r.earned_pence+r.adjustment_pence)) filter(where r.qualified) earned,
    sum(r.paid_pence) paid,
    sum(case when r.commission_status='on_hold' then 0 when r.commission_status='reversed' then -r.paid_pence else greatest(0,coalesce(r.earned_pence,0)+r.adjustment_pence)-r.paid_pence end) outstanding
  from public.icsh_affiliate_referral_report r where r.affiliate_id=a.id
) t on true;
revoke all on public.icsh_affiliate_referral_report,public.icsh_affiliate_directory from public,anon,authenticated;
grant select on public.icsh_affiliate_referral_report,public.icsh_affiliate_directory to service_role;

do $block$
declare sig text;
begin
  for sig in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on p.pronamespace=n.oid
    where n.nspname='public' and p.proname like 'icsh_affiliate\_%' escape '\'
  loop
    execute 'revoke all on function '||sig||' from public,anon,authenticated';
    execute 'grant execute on function '||sig||' to service_role';
  end loop;
end $block$;
commit;

-- Append-only group arrivals. No changes to booking or payment records.
create table public.icsh_arrivals (
 event_id uuid not null references public.icsh_events(id),
 booking_id uuid not null,
 expected integer not null check(expected>=0),
 arriving integer not null check(arriving>0),
 checked_at timestamptz not null default clock_timestamp(),
 actor text not null,
 primary key(event_id,booking_id,expected)
);
alter table public.icsh_arrivals enable row level security;
revoke all on public.icsh_arrivals from public,anon,authenticated,service_role;
grant select,insert on public.icsh_arrivals to service_role;

create view public.icsh_gate_bookings with (security_invoker=true) as
with eligible as (
 select e.id event_id,s.id booking_id,'event' kind,r->>'reference' reference,
 r->'contact'->>'name' booker,r->'contact'->>'email' email,
 jsonb_array_length(r->'attendees') places
 from public.icsh_events e join public.icsh_forms f on f.kind='tickets'
 and (f.id=any(e.form_ids) or (e.source_type='tickets' and f.id::text=e.source_key))
 join public.icsh_submissions s on s.form_id=f.id and s.mode='live'
 cross join lateral (select s.answers->'record' as r) rec
 where coalesce(r->>'paymentReview','false')='false' and
 ((r->>'status'='confirmed_free' and r->>'total'='0') or
 (r->>'status'='confirmed_paid' and r->'payment'->>'verified'='true'
 and r->'payment'->>'status'='paid' and coalesce(r->'payment'->>'refundedAmount','0')='0'))
 union all
 select e.id,b.id,'iftari',b.reference,concat_ws(' ',b.contact->>'firstName',b.contact->>'lastName'),
 b.contact->>'email',(select sum(value::integer)::integer from jsonb_each_text(b.quantities)
 where key in ('member','nonmember','child','under5'))
 from public.icsh_events e join public.icsh_iftari_bookings b on e.source_type='iftari' and b.event_slug=e.source_key
 where b.mode='live' and b.status='paid' and b.paid_at is not null and not b.needs_review and b.refunded_amount=0
)
select x.* from eligible x where places>0 and not exists(
 select 1 from public.icsh_entry_management m where m.kind=x.kind and m.entry_id=x.booking_id
 and (m.status is not null or m.deleted_at is not null));
revoke all on public.icsh_gate_bookings from public,anon,authenticated;
grant select on public.icsh_gate_bookings to service_role;

create function public.icsh_gate(p_token text,p_event uuid,p_booking uuid default null,
 p_expected integer default null,p_arriving integer default null) returns jsonb
 language plpgsql security invoker set search_path='' as $$
declare who text; n integer; used integer; result jsonb;
begin
 who:=public.icsh_hub_require(p_token);
 if p_booking is not null then
  perform 1 from public.icsh_events where id=p_event and not archived and status not in ('cancelled','completed')
    and published_status not in ('cancelled','completed') for update;
  if not found then raise exception 'This event is closed.'; end if;
  perform 1 from public.icsh_submissions where id=p_booking for update;
  perform 1 from public.icsh_iftari_bookings where id=p_booking for update;
  select places into n from public.icsh_gate_bookings where event_id=p_event and booking_id=p_booking;
  if n is null then raise exception 'No eligible booking. Check event, payment and refund status.';end if;
  select coalesce(sum(arriving),0) into used from public.icsh_arrivals where event_id=p_event and booking_id=p_booking;
  if used is distinct from p_expected or p_arriving is null or p_arriving<1 or p_arriving>n-used then
   raise exception 'Attendance changed or booking full. Refresh and check the remaining places.';
  end if;
  insert into public.icsh_arrivals(event_id,booking_id,expected,arriving,actor)
  values(p_event,p_booking,used,p_arriving,who);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',b.booking_id,'name',b.booker,'email',b.email,
 'reference',b.reference,'places',b.places,'arrived',a.used,'last',a.last_at) order by b.booker,b.reference),'[]'::jsonb)
 into result from public.icsh_gate_bookings b cross join lateral
 (select coalesce(sum(arriving),0) used,max(checked_at) last_at from public.icsh_arrivals
 where event_id=p_event and booking_id=b.booking_id) a where b.event_id=p_event;
 return result;
end $$;
revoke all on function public.icsh_gate(text,uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.icsh_gate(text,uuid,uuid,integer,integer) to service_role;

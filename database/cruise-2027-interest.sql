-- Private, server-only expression-of-interest responses. No bookings or payments.
create table public.icsh_cruise_2027_interest (
 id uuid primary key,
 answers jsonb not null check (jsonb_typeof(answers)='object' and octet_length(answers::text)<=16000),
 notice_version text not null,
 submitted_at timestamptz not null default now()
);
create index icsh_cruise_2027_interest_submitted_idx on public.icsh_cruise_2027_interest(submitted_at desc,id);
alter table public.icsh_cruise_2027_interest enable row level security;
revoke all on public.icsh_cruise_2027_interest from public,anon,authenticated,service_role;
grant select,insert on public.icsh_cruise_2027_interest to service_role;

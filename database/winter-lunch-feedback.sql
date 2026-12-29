create table public.icsh_winter_lunch_feedback (
  id uuid primary key,
  ratings smallint[] not null check (
    cardinality(ratings) = 4 and array_position(ratings,null) is null
    and 1 <= all(ratings) and 5 >= all(ratings)
  ),
  comments text check (length(comments) <= 2000),
  submitted_at timestamptz not null default now()
);

alter table public.icsh_winter_lunch_feedback enable row level security;
revoke all on public.icsh_winter_lunch_feedback from public,anon,authenticated,service_role;
grant select,insert on public.icsh_winter_lunch_feedback to service_role;

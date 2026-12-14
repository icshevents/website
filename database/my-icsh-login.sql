-- Ephemeral email challenges and device sessions. No raw code, email or session token.
create table public.icsh_member_logins (
  challenge text primary key,
  contact_id text not null,
  email_key text not null,
  code_key text,
  attempts smallint not null default 0,
  session_key text unique,
  expires_at timestamptz not null default now()+interval '10 minutes',
  check ((session_key is null) <> (code_key is null))
);
create index icsh_login_expiry on public.icsh_member_logins(expires_at);
alter table public.icsh_member_logins enable row level security;
revoke all on public.icsh_member_logins from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.icsh_member_logins to service_role;

create function public.icsh_member_redeem(p_challenge text,p_code text,p_session text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare matched boolean;
begin
  update public.icsh_member_logins set
   attempts=attempts+1,
   session_key=case when code_key=p_code then p_session end,
   expires_at=case when code_key=p_code then now()+interval '30 days' else expires_at end,
   code_key=case when code_key=p_code then null else code_key end
  where challenge=p_challenge and session_key is null and expires_at>now() and attempts<5
  returning session_key is not null into matched;
  return coalesce(matched,false);
end $$;
revoke all on function public.icsh_member_redeem(text,text,text) from public,anon,authenticated;
grant execute on function public.icsh_member_redeem(text,text,text) to service_role;

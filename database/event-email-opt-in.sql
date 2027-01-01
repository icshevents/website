-- Record the exact optional consent shown by the application in the same
-- transaction as the response, including when a successful request is retried.
create or replace function public.icsh_custom_form_submit_with_email_opt_in(
  p_slug text, p_id uuid, p_version integer, p_answers jsonb, p_hash text, p_wording text
) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if p_wording is null or length(btrim(p_wording)) not between 1 and 250 then
    raise exception using errcode='22023', message='Invalid consent wording';
  end if;

  result := public.icsh_custom_form_submit(p_slug,p_id,p_version,p_answers,p_hash);

  update public.icsh_submissions
     set answers=jsonb_set(answers,'{record,contact,emailOptIn}',jsonb_build_object('wording',p_wording))
   where id=p_id
     and answers->>'requestHash'=p_hash
     and nullif(btrim(answers#>>'{record,contact,email}'),'') is not null
     and answers#>'{record,contact,emailOptIn}' is null;

  if not found and not exists (
    select 1 from public.icsh_submissions where id=p_id
      and answers->>'requestHash'=p_hash and answers#>'{record,contact,emailOptIn}' is not null
  ) then
    raise exception using errcode='22023', message='Enter an email address to opt in';
  end if;
  return result;
end $$;
revoke all on function public.icsh_custom_form_submit_with_email_opt_in(text,uuid,integer,jsonb,text,text)
from public,anon,authenticated;
grant execute on function public.icsh_custom_form_submit_with_email_opt_in(text,uuid,integer,jsonb,text,text)
to service_role;

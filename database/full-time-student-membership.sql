-- Allow verified zero-fee student memberships at any age.
CREATE OR REPLACE FUNCTION public.icsh_free_membership_eligible(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare a public.icsh_membership_applications;dob date;created date;
begin
 select * into a from public.icsh_membership_applications where id=p_id;
 if a.id is null or a.deleted_at is not null or a.mode<>'live' or a.test_data or a.fee_pence<>0 or a.payment_status<>'not_required'
  or a.answers->>'terms' is distinct from 'true' or a.answers->>'accuracy' is distinct from 'true'
  or a.answers->>'dob' is null or a.answers->>'dob' !~ '^[0-9]{2}/[0-9]{2}/[0-9]{4}$'
  or (a.bigin_sync_status='synced' or (a.bigin_sync_status='review_required' and a.last_error_code='RENEWAL')) is not true then return false;end if;
 begin dob:=to_date(a.answers->>'dob','DD/MM/YYYY');exception when others then return false;end;
 created:=(a.created_at at time zone 'Europe/London')::date;
 if to_char(dob,'DD/MM/YYYY')<>a.answers->>'dob' or dob<'1900-01-01' or dob>created then return false;end if;
 return coalesce(a.category='student' and a.answers->>'education'='yes' and a.answers->>'studentDeclaration'='true',false);
end $function$;

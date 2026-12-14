-- Apply before releasing membership source tracking. Preserves original attribution
-- when a member returns through a different link to finish an unpaid application.
begin;
do $$
declare definition text;
begin
  select pg_get_functiondef('public.icsh_membership_application_resume(jsonb,text,integer,text)'::regprocedure) into definition;
  if position($old$(a.answers-'mobile'-'mobileVerificationId')$old$ in definition)=0
    or position($old$(p_answers-'mobile'-'mobileVerificationId')$old$ in definition)=0 then
    raise exception 'Unexpected membership retry definition; review before applying';
  end if;
  definition:=replace(definition,$old$(a.answers-'mobile'-'mobileVerificationId')$old$,$new$(a.answers-'mobile'-'mobileVerificationId'-'source')$new$);
  definition:=replace(definition,$old$(p_answers-'mobile'-'mobileVerificationId')$old$,$new$(p_answers-'mobile'-'mobileVerificationId'-'source')$new$);
  execute definition;
end $$;
commit;

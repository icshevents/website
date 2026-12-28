-- Keep the survey in the existing Events Hub, outside the public event catalogue.
alter table public.icsh_events add constraint icsh_member_survey_2027_unlisted
 check (id <> 'e1896204-7e99-4e5d-af41-57576d368dc1' or (not visible and published is null));

CREATE OR REPLACE FUNCTION public.icsh_events_booking_access(p_type text, p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.icsh_events;f public.icsh_forms;c jsonb;cfg jsonb;at_limit boolean:=false;enabled boolean:=true;
begin
 if p_type<>'iftari' then
  select * into f from public.icsh_forms where ((p_type='tickets' and kind='tickets') or p_type in ('festival','form')) and (id::text=p_key or slug=p_key);
 end if;
 if f.id is not null then select * into e from public.icsh_events where f.id=any(form_ids);
 else select * into e from public.icsh_events where (source_type=p_type and (source_key=p_key or slug=p_key));
  if e.source_type='tickets' then select * into f from public.icsh_forms where id=e.source_key::uuid;end if;
 end if;
 if e.id is null then return jsonb_build_object('managed',false,'visible',true,'canBook',true,'cancelled',false);end if;
 -- The survey is public by direct link while its organiser record stays hidden.
 if p_type='form' and f.id='02d80105-83f5-427a-a1b7-7a44ffdfb520' and e.id='e1896204-7e99-4e5d-af41-57576d368dc1' then
  at_limit:=coalesce((public.icsh_form_capacity(f.id)->>'limitReached')::boolean,false);
  return jsonb_build_object('limitReached',at_limit,'managed',true,'slug',e.slug,'visible',false,'cancelled',false,
    'canBook',not at_limit and f.status='published');
 end if;
 c:=e.published;
 if f.id is not null then cfg:=f.configuration;at_limit:=coalesce((public.icsh_form_capacity(f.id)->>'limitReached')::boolean,false);enabled:=f.status='published';
 elsif e.source_type='iftari' then select configuration into cfg from public.icsh_iftari_settings where slug=e.source_key;at_limit:=coalesce((public.icsh_form_capacity(e.id)->>'limitReached')::boolean,false);enabled:=cfg->>'status'='published';
 else cfg:=c;end if;
 return jsonb_build_object('limitReached',at_limit,'managed',true,'slug',e.slug,'visible',e.visible and c is not null,'cancelled',e.published_status='cancelled',
 'canBook',not at_limit and enabled and e.visible and c is not null and e.published_status='published'
 and (f.kind='custom' or coalesce((c->>'bookingEnabled')::boolean,false))
 and coalesce((cfg->>'startsAt')::timestamptz,(c->>'startsAt')::timestamptz)>now()
 and (nullif(cfg->>'bookingOpens','')::timestamptz is null or (cfg->>'bookingOpens')::timestamptz<=now())
 and (nullif(cfg->>'bookingCloses','')::timestamptz is null or (cfg->>'bookingCloses')::timestamptz>now()));
end $function$;

CREATE OR REPLACE FUNCTION public.icsh_custom_form_public(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare f public.icsh_forms;e public.icsh_events;a jsonb;
begin select * into f from public.icsh_forms where slug=p_slug and kind='custom' and status='published';if f.id is null then return null;end if;
 select * into e from public.icsh_events where f.id=any(form_ids) and ((visible and published is not null and published_status not in ('completed','cancelled')) or (f.id='02d80105-83f5-427a-a1b7-7a44ffdfb520' and id='e1896204-7e99-4e5d-af41-57576d368dc1'));if e.id is null then return null;end if;
 a:=public.icsh_events_booking_access('form',p_slug);
 return jsonb_build_object('id',f.id,'slug',f.slug,'title',f.title,'description',f.configuration->>'description','fields',f.configuration->'fields','version',f.configuration->'version','limitReached',a->'limitReached','eventTitle',coalesce(e.published->>'title',e.draft->>'title'),'eventSlug',e.slug,'open',a->'canBook');end $function$;

insert into public.icsh_forms (id, slug, title, status, kind, configuration, mode)
values ('02d80105-83f5-427a-a1b7-7a44ffdfb520', 'member-survey-2027', 'ICSH Member Survey 2027', 'published', 'custom', $survey${
  "id": "02d80105-83f5-427a-a1b7-7a44ffdfb520",
  "eventId": "e1896204-7e99-4e5d-af41-57576d368dc1",
  "title": "ICSH Member Survey 2027",
  "description": "Help shape ICSH’s 2027 events. Tell us what you’d take part in, what you’d invite others to, and what would make it easier for you or your family to join.",
  "slug": "member-survey-2027",
  "fields": [
    {
      "id": "first_name",
      "label": "First name",
      "type": "text",
      "required": true,
      "options": []
    },
    {
      "id": "last_name",
      "label": "Last name",
      "type": "text",
      "required": true,
      "options": []
    },
    {
      "id": "age",
      "label": "Age in years",
      "type": "text",
      "required": true,
      "options": []
    },
    {
      "id": "activities",
      "label": "Which activities would you be most likely to take part in?",
      "type": "text",
      "required": true,
      "options": [
        "Community meals and food festivals",
        "Family fun days",
        "Sports and fitness",
        "Walks and day trips",
        "Quizzes and games",
        "Arts, crafts and cultural events",
        "Skills and careers workshops",
        "Health and wellbeing sessions",
        "Charity and volunteering projects",
        "Islamic talks and faith-based activities",
        "Interfaith and community events",
        "None of these"
      ]
    },
    {
      "id": "invitations",
      "label": "Which activities would you be most likely to invite a friend, neighbour or colleague who isn’t an ICSH member to?",
      "type": "text",
      "required": true,
      "options": [
        "Community meals and food festivals",
        "Family fun days",
        "Sports and fitness",
        "Walks and day trips",
        "Quizzes and games",
        "Arts, crafts and cultural events",
        "Skills and careers workshops",
        "Health and wellbeing sessions",
        "Charity and volunteering projects",
        "Islamic talks and faith-based activities",
        "Interfaith and community events",
        "None of these"
      ]
    },
    {
      "id": "all_faiths",
      "label": "Would you attend an ICSH event open to people of all faiths and none?",
      "type": "radio",
      "required": true,
      "options": [
        "Yes",
        "No",
        "Not sure"
      ]
    },
    {
      "id": "local_events",
      "label": "Would you attend a local event organised by a non-Muslim community group?",
      "type": "radio",
      "required": true,
      "options": [
        "Yes",
        "No",
        "Not sure"
      ]
    },
    {
      "id": "community_groups",
      "label": "If ICSH worked with other local groups, which activity would you be most likely to join?",
      "type": "radio",
      "required": true,
      "options": [
        "Shared meal or food festival",
        "Family fun day",
        "Sports or outdoor activity",
        "Charity or community volunteering",
        "Cultural celebration",
        "Interfaith discussion",
        "None of these",
        "Not sure"
      ]
    },
    {
      "id": "attendance_times",
      "label": "When are you most likely to attend?",
      "type": "text",
      "required": true,
      "options": [
        "Weekday daytime",
        "Weekday evening",
        "Saturday daytime",
        "Saturday evening",
        "Sunday daytime",
        "Sunday evening",
        "No preference"
      ]
    },
    {
      "id": "access",
      "label": "What would make it easier for you or your family to attend?",
      "type": "text",
      "required": true,
      "options": [
        "Free or lower-cost tickets",
        "Family ticket prices",
        "More notice",
        "A venue near public transport",
        "Easier parking",
        "Step-free access and accessible facilities",
        "Activities for children",
        "Clear food and dietary information",
        "Clear information about who the event is for",
        "None of these"
      ]
    },
    {
      "id": "price",
      "label": "What would you usually be comfortable paying per person for a local activity without a meal?",
      "type": "radio",
      "required": true,
      "options": [
        "Free events only",
        "Up to £5",
        "£6–£10",
        "£11–£20",
        "Over £20",
        "It depends on the activity"
      ]
    },
    {
      "id": "youth_activities",
      "label": "What would you like ICSH to offer young people?",
      "type": "text",
      "required": false,
      "options": [
        "Sports and fitness",
        "Gaming or quiz nights",
        "Creative arts and media",
        "Day trips and outdoor activities",
        "Careers, CV and interview support",
        "Mentoring and life skills",
        "Charity and volunteering",
        "Faith and identity discussions",
        "Relaxed socials",
        "None of these"
      ]
    },
    {
      "id": "youth_planning",
      "label": "Would you like to help choose, plan or run ICSH youth activities?",
      "type": "radio",
      "required": false,
      "options": [
        "Yes",
        "No",
        "Maybe"
      ]
    },
    {
      "id": "volunteering",
      "label": "Would you like to join an ICSH committee as a volunteer?",
      "type": "radio",
      "required": true,
      "options": [
        "Yes",
        "No"
      ]
    },
    {
      "id": "volunteer_areas",
      "label": "Which committee or volunteer area would you like to help with?",
      "type": "text",
      "required": false,
      "options": [
        "Events and Activities",
        "Youth Activities",
        "Membership",
        "Community Outreach",
        "Fundraising",
        "Communications",
        "Happy to help wherever needed"
      ]
    },
    {
      "id": "feedback",
      "label": "Is there anything else you’d like ICSH to consider when planning activities for 2027?",
      "type": "textarea",
      "required": false,
      "options": []
    }
  ],
  "status": "published",
  "version": 1
}$survey$::jsonb, 'live');

insert into public.icsh_events (id, slug, source_type, form_ids, draft)
values ('e1896204-7e99-4e5d-af41-57576d368dc1', 'member-survey-2027', 'none', array['02d80105-83f5-427a-a1b7-7a44ffdfb520'::uuid],
 $survey${"title":"ICSH Member Survey 2027","description":"Help shape ICSH’s 2027 events. Tell us what you’d take part in, what you’d invite others to, and what would make it easier for you or your family to join.","startsAt":"2027-01-01T00:00:00Z","endsAt":"2027-01-01T01:00:00Z","venue":"Online survey","address":"","image":"","childTickets":false,"bookingType":"information","externalUrl":"","capacity":null,"bookingOpens":null,"bookingCloses":null,"bookingEnabled":false,"prices":{"member":0,"nonmember":0,"child":0,"childNonmember":0,"under5":0},"instructions":""}$survey$::jsonb);

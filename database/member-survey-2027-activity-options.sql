-- Update the published survey definition. Submission snapshots retain their original labels and choices.
update public.icsh_forms f
set configuration = jsonb_set(f.configuration, '{fields}', (
  select jsonb_agg(
    case
      when field->>'id' in ('activities', 'invitations') then jsonb_set(field, '{options}', (
        select jsonb_agg(
          case when choice = to_jsonb('Interfaith and community events'::text)
            then to_jsonb('Holidays abroad / cruises'::text)
            else choice
          end order by choice_position
        )
        from jsonb_array_elements(field->'options') with ordinality as options(choice, choice_position)
      ), false)
      when field->>'id' = 'community_groups' then field || jsonb_build_object(
        'label', 'If ICSH worked with other local groups, would you take part in an activity?',
        'options', jsonb_build_array('Yes', 'No')
      )
      when field->>'id' = 'attendance_times' then jsonb_set(
        field, '{label}', to_jsonb('When are you most likely to attend social events?'::text), false
      )
      else field
    end order by position
  )
  from jsonb_array_elements(f.configuration->'fields') with ordinality as fields(field, position)
), false)
where f.id = '02d80105-83f5-427a-a1b7-7a44ffdfb520'
  and f.slug = 'member-survey-2027';

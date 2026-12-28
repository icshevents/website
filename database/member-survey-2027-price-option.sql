-- Remove the option from the published survey while preserving saved responses.
-- Keep the form version so a page already open can submit the remaining choices.
update public.icsh_forms f
set configuration = jsonb_set(f.configuration, '{fields}', (
  select jsonb_agg(
    case when field->>'id' = 'price'
      then jsonb_set(field, '{options}', (field->'options') - 'Free events only', false)
      else field
    end
    order by position
  )
  from jsonb_array_elements(f.configuration->'fields') with ordinality as fields(field, position)
), false)
where f.id = '02d80105-83f5-427a-a1b7-7a44ffdfb520'
  and f.slug = 'member-survey-2027'
  and exists (
    select 1
    from jsonb_array_elements(f.configuration->'fields') field
    where field->>'id' = 'price' and (field->'options') ? 'Free events only'
  );

alter table public.icsh_winter_lunch_feedback
  drop constraint icsh_winter_lunch_feedback_ratings_check,
  add constraint icsh_winter_lunch_feedback_ratings_check check (
    cardinality(ratings) in (4, 5) and array_position(ratings, null) is null
    and 1 <= all(ratings) and 5 >= all(ratings)
  );

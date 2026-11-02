-- Speed audit, 2 Nov 2026. Tables are tiny today, so students won't feel this yet; it keeps pages fast as they grow.
-- Safe to re-run.

-- Indexes for the columns the app filters on and the ones deletes cascade through.
create index if not exists bookings_student_idx on public.bookings (student_id);
create index if not exists bookings_tutor_idx on public.bookings (tutor_id);
create index if not exists booking_messages_sender_idx on public.booking_messages (sender_id);
create index if not exists buddy_events_user_idx on public.buddy_events (user_id);
create index if not exists cbt_attempts_user_idx on public.cbt_attempts (user_id);
create index if not exists cbt_attempts_set_idx on public.cbt_attempts (cbt_set_id);
create index if not exists cbt_attempt_answers_attempt_idx on public.cbt_attempt_answers (attempt_id);
create index if not exists cbt_questions_set_idx on public.cbt_questions (cbt_set_id);
create index if not exists cbt_sets_user_idx on public.cbt_sets (user_id);
create index if not exists cbt_sets_course_idx on public.cbt_sets (course_id);
create index if not exists chat_messages_user_idx on public.chat_messages (user_id);
create index if not exists cheers_from_idx on public.cheers (from_user);
create index if not exists departments_school_idx on public.departments (school_id);
create index if not exists essay_questions_user_idx on public.essay_questions (user_id);
create index if not exists essay_submissions_user_idx on public.essay_submissions (user_id);
create index if not exists file_owners_user_idx on public.file_owners (user_id);
create index if not exists friendships_addressee_idx on public.friendships (addressee);
create index if not exists handout_sets_user_idx on public.handout_sets (user_id);
create index if not exists handouts_course_idx on public.handouts (course_id);
create index if not exists library_items_course_idx on public.library_items (course_id);
create index if not exists profile_courses_course_idx on public.profile_courses (course_id);

-- Row rules: work out who is asking once per query, not once per row. The rules themselves don't change.
do $$
declare p record; q text; c text; stmt text;
begin
  for p in select schemaname, tablename, policyname, qual, with_check from pg_policies
           where schemaname = 'public' and (qual ~ 'auth\.uid\(\)' or with_check ~ 'auth\.uid\(\)')
  loop
    -- Skip uses already wrapped, by marking them first and restoring them afterwards.
    q := replace(replace(p.qual, '( SELECT auth.uid() AS uid)', '@@'), 'auth.uid()', '(select auth.uid())');
    q := replace(q, '@@', '( SELECT auth.uid() AS uid)');
    c := replace(replace(p.with_check, '( SELECT auth.uid() AS uid)', '@@'), 'auth.uid()', '(select auth.uid())');
    c := replace(c, '@@', '( SELECT auth.uid() AS uid)');
    stmt := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if q is not null then stmt := stmt || ' using (' || q || ')'; end if;
    if c is not null then stmt := stmt || ' with check (' || c || ')'; end if;
    execute stmt;
  end loop;
end $$;

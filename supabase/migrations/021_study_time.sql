-- PassPal 021: real study time (Stage 2). Reading, Kiki chats and the study timer fill the daily goal. This is kept
-- apart from practice_days: it earns no XP and leaderboards don't read it. 10 minutes of reading in a day keeps a
-- streak alive, which /api/study-time handles.

create table if not exists public.study_time (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  source text not null check (source in ('read', 'kiki', 'timer')),
  seconds int not null default 0,
  primary key (user_id, day, source)
);
alter table public.study_time enable row level security;
create policy "own study time" on public.study_time for select to authenticated using (user_id = auth.uid());

-- Adds time for the signed-in student and returns the day's new total for that source. A day holds 14 hours at most.
create or replace function public.add_study_time(p_day date, p_source text, p_seconds int) returns int
language plpgsql security definer set search_path = public as $$
declare v_total int;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  insert into study_time (user_id, day, source, seconds)
    values (auth.uid(), p_day, p_source, least(greatest(p_seconds, 0), 50400))
  on conflict (user_id, day, source) do update set seconds = least(study_time.seconds + greatest(p_seconds, 0), 50400)
  returning seconds into v_total;
  return v_total;
end $$;
revoke execute on function public.add_study_time(date, text, int) from public, anon;
grant execute on function public.add_study_time(date, text, int) to authenticated;

-- Goals run from 5 minutes to 5 hours.
alter table public.profiles add constraint daily_goal_range check (daily_goal_minutes between 5 and 300);

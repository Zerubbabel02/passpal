-- PassPal 008: more fair play (second review). Students can no longer edit their own XP, streak or practice
-- records; the daily win-bonus limit can't be dodged; screens only show XP that was really paid; a challenge
-- declined or expired mid-game still counts the turn you played.

-- ---------- Profiles, practice days and the buddy feed: only the server writes progress ----------
-- Students keep editing their own details and settings (the RLS policy still limits them to their own row).
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name, display_name, username, school, department, level, daily_goal_minutes, avatar_url,
  theme, accent, kiki_tone, greetings_on, sound_on, reminder_on, show_on_leaderboard) on public.profiles to authenticated;
-- Practice time (the week's rings, buddy streaks) and buddy-feed posts come only from recordPractice on the server.
revoke insert, update, delete on public.practice_days from anon, authenticated;
revoke insert, update, delete on public.buddy_events from anon, authenticated;

-- ---------- XP claims remember how much was actually paid ----------
alter table public.xp_claims add column if not exists xp int;  -- null on rows from before 008 (treated as paid)

create or replace function public.grant_xp(p_user uuid, p_key text, p_xp int, p_course uuid default null, p_kind text default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  day_start timestamptz := date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
  today_total int;
  amt int := 0;
  k text := left(p_key, 120);
begin
  if p_user is null then return 0; end if;
  -- One grant at a time per student, so parallel requests can't all slip under the daily limit.
  perform pg_advisory_xact_lock(hashtextextended('xp:' || p_user::text, 0));
  if k is not null then
    insert into xp_claims (user_id, key, xp) values (p_user, k, 0) on conflict do nothing;
    if not found then return null; end if;
  end if;
  if coalesce(p_xp, 0) > 0 then
    select coalesce(sum(xp), 0) into today_total from xp_log where user_id = p_user and created_at >= day_start;
    amt := greatest(0, least(p_xp, 150, 800 - today_total));
    if amt > 0 then
      insert into xp_log (user_id, xp, course_id, kind) values (p_user, amt, p_course, left(p_kind, 20));
      update profiles set xp = coalesce(xp, 0) + amt where id = p_user;
    end if;
  end if;
  if k is not null then update xp_claims set xp = amt where user_id = p_user and key = k; end if;
  return amt;
end $$;
revoke execute on function public.grant_xp(uuid, text, int, uuid, text) from public, anon, authenticated;
grant execute on function public.grant_xp(uuid, text, int, uuid, text) to service_role;

-- ---------- Challenges ----------
-- Adds course_id (so playing XP counts on the Course board), and what was really paid: bonus (the winner's +20)
-- and earned (your own XP for playing, once the server has granted it).
create or replace function public.challenge_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c challenges;
  other uuid;
  mine boolean;
  shown boolean;
  result jsonb;
begin
  perform _expire_challenges();
  select * into c from challenges where id = p_id;
  if c.id is null or uid is null or uid not in (c.challenger, c.opponent) then raise exception 'challenge not found'; end if;
  mine := uid = c.challenger;
  other := case when mine then c.opponent else c.challenger end;
  shown := c.status <> 'open'
    or (mine and (c.challenger_started_at is not null or c.challenger_done_at is not null))
    or (not mine and (c.opponent_started_at is not null or c.opponent_done_at is not null));
  select jsonb_build_object(
    'id', c.id, 'qtype', c.qtype, 'title', c.title, 'n', c.n, 'status', c.status, 'course_id', c.course_id,
    'created_at', c.created_at, 'expires_at', c.expires_at, 'winner', c.winner,
    'bonus', exists (select 1 from xp_claims k where k.user_id = c.winner and k.key = 'challenge_win:' || c.id::text and coalesce(k.xp, 1) > 0),
    'earned', (select k.xp from xp_claims k where k.user_id = uid and k.key = 'challenge:' || c.id::text),
    'i_am', case when mine then 'challenger' else 'opponent' end,
    'me', jsonb_build_object('id', uid,
      'started', case when mine then c.challenger_started_at is not null else c.opponent_started_at is not null end,
      'done', case when mine then c.challenger_done_at is not null else c.opponent_done_at is not null end,
      'score', case when mine then c.challenger_score else c.opponent_score end,
      'ms', case when mine then c.challenger_ms else c.opponent_ms end),
    'them', jsonb_build_object('id', other,
      'name', (select coalesce(nullif(trim(display_name), ''), nullif(split_part(trim(full_name), ' ', 1), ''), username) from profiles where id = other),
      'avatar_url', (select avatar_url from profiles where id = other),
      'done', case when mine then c.opponent_done_at is not null else c.challenger_done_at is not null end,
      'answered', (select count(*) from challenge_answers a where a.challenge_id = c.id and a.user_id = other),
      'score', case when c.status = 'done' then (case when mine then c.opponent_score else c.challenger_score end) end),
    'questions', (select jsonb_agg(jsonb_build_object(
        'idx', q.idx,
        'question_text', case when shown then q.question_text end,
        'options', case when shown then q.options end,
        'my_answer', a.answer, 'correct', a.correct,
        'right_answer', case when a.idx is not null or c.status <> 'open' then q.answer end,
        'explanation', case when a.idx is not null or c.status <> 'open' then q.explanation end
      ) order by q.idx)
      from challenge_questions q
      left join challenge_answers a on a.challenge_id = q.challenge_id and a.idx = q.idx and a.user_id = uid
      where q.challenge_id = c.id)
  ) into result;
  return result;
end $$;

-- Finishes your turn (see 007). Changes: the daily limit of 3 win bonuses per pair counts bonuses actually paid
-- today, under a lock for the pair (so midnight or parallel finishes can't dodge it); and if the challenge was
-- declined or ran out of time while you were playing, your turn is still recorded (no winner).
create or replace function public.challenge_finish(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c challenges;
  sc int;
  tm int;
  began timestamptz;
  w uuid;
  loser uuid;
  day_start timestamptz := date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
begin
  perform _expire_challenges();
  select * into c from challenges where id = p_id for update;
  if c.id is null or uid is null or uid not in (c.challenger, c.opponent) then raise exception 'challenge not found'; end if;
  select count(*) filter (where correct) into sc from challenge_answers where challenge_id = p_id and user_id = uid;
  began := case when uid = c.challenger then c.challenger_started_at else c.opponent_started_at end;
  tm := case when began is null then 2000000000 else least(2000000000, (extract(epoch from now() - began) * 1000)::bigint)::int end;
  if c.status = 'open' then
    if uid = c.challenger and c.challenger_done_at is null then
      update challenges set challenger_done_at = now(), challenger_score = sc, challenger_ms = tm where id = p_id;
    elsif uid = c.opponent and c.opponent_done_at is null then
      update challenges set opponent_done_at = now(), opponent_score = sc, opponent_ms = tm where id = p_id;
    end if;
    select * into c from challenges where id = p_id;
    if c.challenger_done_at is not null and c.opponent_done_at is not null then
      w := case
        when c.challenger_score > c.opponent_score then c.challenger
        when c.opponent_score > c.challenger_score then c.opponent
        when c.challenger_ms < c.opponent_ms then c.challenger
        when c.opponent_ms < c.challenger_ms then c.opponent
      end;
      update challenges set status = 'done', winner = w where id = p_id;
      if w is not null then
        loser := case when w = c.challenger then c.opponent else c.challenger end;
        perform pg_advisory_xact_lock(hashtextextended('pair:' || least(c.challenger, c.opponent)::text || ':' || greatest(c.challenger, c.opponent)::text, 0));
        if (select count(*) from challenge_answers where challenge_id = p_id and user_id = loser) * 2 >= c.n
           and (select count(*) from xp_claims k
                join challenges x on k.key = 'challenge_win:' || x.id::text
                where k.user_id in (c.challenger, c.opponent) and k.created_at >= day_start and coalesce(k.xp, 1) > 0
                  and least(x.challenger, x.opponent) = least(c.challenger, c.opponent)
                  and greatest(x.challenger, x.opponent) = greatest(c.challenger, c.opponent)) < 3 then
          perform grant_xp(w, 'challenge_win:' || p_id::text, 20, c.course_id, 'challenge_win');
        end if;
      end if;
    end if;
  elsif c.status in ('declined', 'expired') then
    if uid = c.challenger and c.challenger_done_at is null and c.challenger_started_at is not null then
      update challenges set challenger_done_at = now(), challenger_score = sc, challenger_ms = tm where id = p_id;
    elsif uid = c.opponent and c.opponent_done_at is null and c.opponent_started_at is not null then
      update challenges set opponent_done_at = now(), opponent_score = sc, opponent_ms = tm where id = p_id;
    end if;
  end if;
  return challenge_get(p_id);
end $$;

-- The opponent can say no, but only before starting (after that, just leaving lets it run out).
create or replace function public.challenge_decline(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update challenges set status = 'declined'
  where id = p_id and opponent = auth.uid() and status = 'open' and opponent_done_at is null and opponent_started_at is null;
$$;

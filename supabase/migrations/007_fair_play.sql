-- PassPal 007: fair play. Fixes from the review of 006 (XP can't be faked or raced, challenge times are
-- measured by the server, buddy requests can't be forced, course boards count course XP only).

-- ---------- XP: one locked, capped way in ----------
-- Remembers which activities already paid out ("quiz:<attempt>", "essay:<submission>", "chat:<day>",
-- "challenge:<id>"), so a double tap or a replayed request can never count twice. Nobody reads it directly.
create table if not exists public.xp_claims (
  user_id uuid not null references public.profiles(id) on delete cascade,
  key text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.xp_claims enable row level security;
revoke all on public.xp_claims from anon, authenticated;

-- Grants XP: at most 150 per activity and 800 per day (Nigeria time), and adds it to the profile total in the
-- same step. Returns the amount added, or null if p_key was already counted. Only the PassPal server (service
-- role) and the database's own functions can call it, so students can't award themselves XP from the browser.
create or replace function public.grant_xp(p_user uuid, p_key text, p_xp int, p_course uuid default null, p_kind text default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  day_start timestamptz := date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
  today_total int;
  amt int;
begin
  if p_user is null then return 0; end if;
  -- One grant at a time per student, so parallel requests can't all slip under the daily limit.
  perform pg_advisory_xact_lock(hashtextextended('xp:' || p_user::text, 0));
  if p_key is not null then
    insert into xp_claims (user_id, key) values (p_user, left(p_key, 120)) on conflict do nothing;
    if not found then return null; end if;
  end if;
  if coalesce(p_xp, 0) <= 0 then return 0; end if;
  select coalesce(sum(xp), 0) into today_total from xp_log where user_id = p_user and created_at >= day_start;
  amt := greatest(0, least(p_xp, 150, 800 - today_total));
  if amt > 0 then
    insert into xp_log (user_id, xp, course_id, kind) values (p_user, amt, p_course, left(p_kind, 20));
    update profiles set xp = coalesce(xp, 0) + amt where id = p_user;
  end if;
  return amt;
end $$;
revoke execute on function public.grant_xp(uuid, text, int, uuid, text) from public, anon, authenticated;
grant execute on function public.grant_xp(uuid, text, int, uuid, text) to service_role;

-- The old browser-callable version trusted the amount it was given.
drop function if exists public.log_xp(int, uuid, text);

-- ---------- Weekly leaderboard: the Course tab counts XP earned in that course ----------
create index if not exists xp_log_course_time on public.xp_log (course_id, created_at);
create or replace function public.leaderboard(p_scope text, p_course uuid default null)
returns table (user_id uuid, name text, username text, avatar_url text, xp int, rank int, is_me boolean)
language sql stable security definer set search_path = public as $$
  with me as (
    select id, lower(trim(department)) as dep, lower(trim(coalesce(level, ''))) as lvl from profiles where id = auth.uid()
  ),
  week_start as (
    select date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' as t
  ),
  pool as (
    select p.id from profiles p, me
    where (p.show_on_leaderboard or p.id = me.id) and (
      p_scope = 'all'
      or (p_scope = 'class' and me.dep is not null and me.dep <> ''
          and lower(trim(p.department)) = me.dep and lower(trim(coalesce(p.level, ''))) = me.lvl)
      or (p_scope = 'course' and p_course is not null
          and exists (select 1 from profile_courses pc where pc.profile_id = p.id and pc.course_id = p_course))
      or (p_scope = 'buddies' and (p.id = me.id or are_friends(me.id, p.id)))
    )
  ),
  scored as (
    select pool.id, coalesce(sum(x.xp), 0)::int as xp
    from pool left join xp_log x on x.user_id = pool.id and x.created_at >= (select t from week_start)
      and (p_scope <> 'course' or x.course_id = p_course)
    group by pool.id
  ),
  ranked as (
    select s.id, s.xp, (rank() over (order by s.xp desc))::int as rnk, row_number() over (order by s.xp desc, s.id) as rn
    from scored s where s.xp > 0 or s.id = auth.uid()
  )
  select r.id,
         coalesce(nullif(trim(p.display_name), ''), nullif(split_part(trim(p.full_name), ' ', 1), ''), p.username)
           || case when trim(coalesce(p.full_name, '')) like '% %' then ' ' || left(split_part(trim(p.full_name), ' ', 2), 1) || '.' else '' end,
         p.username, p.avatar_url, r.xp, r.rnk, r.id = auth.uid()
  from ranked r join profiles p on p.id = r.id
  where r.rn <= 50 or r.id = auth.uid()
  order by r.rnk, r.id;
$$;

-- ---------- Buddies: requests start as pending, and only the person asked can accept ----------
drop policy if exists "friendships request" on public.friendships;
create policy "friendships request" on public.friendships for insert to authenticated
  with check (auth.uid() = requester and requester <> addressee and status = 'pending');
drop policy if exists "friendships respond" on public.friendships;
create policy "friendships respond" on public.friendships for update to authenticated
  using (auth.uid() = addressee and status = 'pending')
  with check (auth.uid() = addressee and status = 'accepted');
-- The app only ever sends requester + addressee, and later status. Nothing else can be written.
revoke insert, update on public.friendships from anon, authenticated;
grant insert (requester, addressee) on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;
alter table public.friendships alter column status set default 'pending';
alter table public.friendships drop constraint if exists friendships_status_chk;
alter table public.friendships add constraint friendships_status_chk check (status in ('pending', 'accepted'));

-- ---------- Challenges: the server keeps the time ----------
alter table public.challenges add column if not exists challenger_started_at timestamptz;
alter table public.challenges add column if not exists opponent_started_at timestamptz;

-- Every read goes through the functions below; scores and times stay hidden until the challenge ends.
drop policy if exists "challenges read own" on public.challenges;
revoke all on public.challenges, public.challenge_questions, public.challenge_answers from anon, authenticated;

-- Everything one player needs to play or view a challenge. Question texts only appear once you've started
-- (challenge_start), and right answers only for questions you've answered or once it's over.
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
    'id', c.id, 'qtype', c.qtype, 'title', c.title, 'n', c.n, 'status', c.status,
    'created_at', c.created_at, 'expires_at', c.expires_at, 'winner', c.winner,
    -- Whether the winner's +20 was actually paid (it isn't when the loser barely played, or after 3 a day).
    'bonus', exists (select 1 from xp_claims k where k.user_id = c.winner and k.key = 'challenge_win:' || c.id::text),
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

-- Starts your clock (only the first call counts) and returns the challenge with its questions.
create or replace function public.challenge_start(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  perform _expire_challenges();
  update challenges set
    challenger_started_at = case when uid = challenger then coalesce(challenger_started_at, now()) else challenger_started_at end,
    opponent_started_at = case when uid = opponent then coalesce(opponent_started_at, now()) else opponent_started_at end
  where id = p_id and status = 'open' and uid in (challenger, opponent);
  return challenge_get(p_id);
end $$;

-- Checks one answer. The time taken is measured here (since your previous answer, or since you started);
-- p_ms from the phone is ignored and only kept so older app versions still work.
create or replace function public.challenge_answer(p_id uuid, p_idx int, p_answer text, p_ms int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c challenges;
  q challenge_questions;
  ok boolean;
  ans text := left(coalesce(p_answer, ''), 200);
  prev challenge_answers;
  since timestamptz;
begin
  perform _expire_challenges();
  select * into c from challenges where id = p_id;
  if c.id is null or uid is null or uid not in (c.challenger, c.opponent) then raise exception 'challenge not found'; end if;
  if c.status <> 'open' then raise exception 'this challenge has finished'; end if;
  if (uid = c.challenger and c.challenger_done_at is not null) or (uid = c.opponent and c.opponent_done_at is not null) then
    raise exception 'you have already finished';
  end if;
  since := case when uid = c.challenger then c.challenger_started_at else c.opponent_started_at end;
  if since is null then raise exception 'start the challenge first'; end if;
  select * into q from challenge_questions where challenge_id = p_id and idx = p_idx;
  if q.challenge_id is null then raise exception 'question not found'; end if;
  select * into prev from challenge_answers where challenge_id = p_id and user_id = uid and idx = p_idx;
  if prev.challenge_id is not null then
    return jsonb_build_object('correct', prev.correct, 'right_answer', q.answer, 'explanation', q.explanation);
  end if;
  if q.options is not null then
    ok := upper(trim(ans)) = upper(trim(q.answer));
  else
    ok := exists (
      select 1 from jsonb_array_elements_text(jsonb_build_array(q.answer) || q.accept) as a(v)
      where _norm(ans) <> '' and (_norm(ans) = _norm(a.v)
        or (length(_norm(a.v)) >= 6 and extensions.levenshtein(_norm(ans), _norm(a.v)) <= 1))
    );
  end if;
  select greatest(since, coalesce(max(created_at), since)) into since from challenge_answers where challenge_id = p_id and user_id = uid;
  insert into challenge_answers (challenge_id, user_id, idx, answer, correct, ms)
  values (p_id, uid, p_idx, ans, ok, least(600000, greatest(0, (extract(epoch from now() - since) * 1000)::int)));
  return jsonb_build_object('correct', ok, 'right_answer', q.answer, 'explanation', q.explanation);
end $$;

-- Finishes your turn. When both have finished, decides the winner (more right answers; if tied, less total
-- time from start to finish, as measured by the server) and gives the winner +20 bonus XP. The bonus only
-- counts when the loser really played (answered at least half), and at most 3 times a day per pair of buddies.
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
        if (select count(*) from challenge_answers where challenge_id = p_id and user_id = loser) * 2 >= c.n
           and (select count(*) from challenges x
                where x.status = 'done' and x.winner is not null and x.id <> p_id and x.created_at >= day_start
                  and ((x.challenger = c.challenger and x.opponent = c.opponent) or (x.challenger = c.opponent and x.opponent = c.challenger))) < 3 then
          perform grant_xp(w, 'challenge_win:' || p_id::text, 20, c.course_id, 'challenge_win');
        end if;
      end if;
    end if;
  end if;
  return challenge_get(p_id);
end $$;

revoke execute on function public.challenge_start(uuid) from public, anon;
grant execute on function public.challenge_start(uuid) to authenticated;

-- ---------- Live play: only you can say you're online ----------
-- Buddies may still read your user:<id> channel and send you invites there, but only you can "track"
-- presence on it, so nobody can make you look online or pretend to be you.
drop policy if exists "passpal realtime write" on realtime.messages;
create policy "passpal realtime write" on realtime.messages for insert to authenticated with check (
  public._rt_allowed(realtime.topic())
  and (realtime.messages.extension <> 'presence'
       or realtime.topic() = 'user:' || auth.uid()::text
       or realtime.topic() like 'challenge:%')
);

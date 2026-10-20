-- PassPal 006: weekly leaderboards and "Challenge a buddy".

-- Fuzzy matching for fill-in-the-gap answers (one small typo is forgiven on longer words).
create extension if not exists fuzzystrmatch with schema extensions;

-- ---------- XP history (powers weekly leaderboards) ----------
alter table public.profiles add column if not exists show_on_leaderboard boolean not null default true;

create table if not exists public.xp_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  xp int not null check (xp between 0 and 200),
  course_id uuid references public.courses(id) on delete set null,
  kind text,
  created_at timestamptz not null default now()
);
create index if not exists xp_log_user_time on public.xp_log (user_id, created_at);
create index if not exists xp_log_time on public.xp_log (created_at);
alter table public.xp_log enable row level security;
drop policy if exists "xp read own" on public.xp_log;
create policy "xp read own" on public.xp_log for select using (user_id = auth.uid());
-- No insert policy: XP is only added through log_xp(), which caps it.

-- Adds XP for the signed-in student: at most 150 per activity and 800 per day (Nigeria time).
-- Returns how much was actually added, so the profile total stays in step.
create or replace function public.log_xp(p_xp int, p_course uuid default null, p_kind text default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  day_start timestamptz := date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
  today_total int;
  amt int;
begin
  if uid is null or coalesce(p_xp, 0) <= 0 then return 0; end if;
  select coalesce(sum(xp), 0) into today_total from xp_log where user_id = uid and created_at >= day_start;
  amt := greatest(0, least(p_xp, 150, 800 - today_total));
  if amt > 0 then
    insert into xp_log (user_id, xp, course_id, kind) values (uid, amt, p_course, left(p_kind, 20));
  end if;
  return amt;
end $$;
revoke execute on function public.log_xp(int, uuid, text) from public, anon;
grant execute on function public.log_xp(int, uuid, text) to authenticated;

-- Weekly leaderboard (resets Monday 00:00 Nigeria time).
-- scope: 'class' (same department and level), 'course', 'buddies' or 'all'. Shows people with XP this week
-- (top 50) plus you. Students who switched "show me on leaderboards" off only appear to themselves.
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
revoke execute on function public.leaderboard(text, uuid) from public, anon;
grant execute on function public.leaderboard(text, uuid) to authenticated;

-- ---------- Challenge a buddy ----------
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  challenger uuid not null references public.profiles(id) on delete cascade,
  opponent uuid not null references public.profiles(id) on delete cascade,
  qtype text not null default 'objective' check (qtype in ('objective', 'fill')),
  course_id uuid references public.courses(id) on delete set null,
  title text,
  n int not null check (n between 3 and 15),
  status text not null default 'open' check (status in ('open', 'done', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours',
  challenger_done_at timestamptz,
  opponent_done_at timestamptz,
  challenger_score int,
  opponent_score int,
  challenger_ms int,
  opponent_ms int,
  winner uuid
);
create index if not exists challenges_challenger on public.challenges (challenger, created_at desc);
create index if not exists challenges_opponent on public.challenges (opponent, created_at desc);

-- Questions and the right answers. Students can never read this table directly: questions come out
-- through challenge_get() without answers, and answers are checked by challenge_answer().
create table if not exists public.challenge_questions (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  idx int not null,
  question_text text not null,
  options jsonb,
  answer text not null,
  accept jsonb not null default '[]'::jsonb,
  explanation text,
  primary key (challenge_id, idx)
);

create table if not exists public.challenge_answers (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  idx int not null,
  answer text,
  correct boolean not null,
  ms int,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id, idx)
);

alter table public.challenges enable row level security;
alter table public.challenge_questions enable row level security;
alter table public.challenge_answers enable row level security;
drop policy if exists "challenges read own" on public.challenges;
create policy "challenges read own" on public.challenges for select using (auth.uid() in (challenger, opponent));
-- No other policies: every change goes through the functions below.

create or replace function public._norm(t text) returns text language sql immutable as $$
  select trim(regexp_replace(regexp_replace(lower(coalesce(t, '')), '[^a-z0-9 ]', ' ', 'g'), '\s+', ' ', 'g'))
$$;

-- Marks challenges whose 12 hours ran out.
create or replace function public._expire_challenges() returns void language sql security definer set search_path = public as $$
  update challenges set status = 'expired'
  where status = 'open' and expires_at < now() and (challenger_done_at is null or opponent_done_at is null);
$$;

-- Creates a challenge with its questions. p_questions: [{question_text, options|null, answer, accept[], explanation}]
create or replace function public.create_challenge(p_opponent uuid, p_qtype text, p_course uuid, p_title text, p_questions jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  cid uuid;
  q jsonb;
  i int := 0;
  cnt int := jsonb_array_length(coalesce(p_questions, '[]'::jsonb));
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_opponent = uid or not are_friends(uid, p_opponent) then raise exception 'you can only challenge your study buddies'; end if;
  if cnt < 3 or cnt > 15 then raise exception 'a challenge needs 3 to 15 questions'; end if;
  if p_qtype not in ('objective', 'fill') then raise exception 'unknown question type'; end if;
  insert into challenges (challenger, opponent, qtype, course_id, title, n)
  values (uid, p_opponent, p_qtype, p_course, left(p_title, 80), cnt) returning id into cid;
  for q in select * from jsonb_array_elements(p_questions) loop
    insert into challenge_questions (challenge_id, idx, question_text, options, answer, accept, explanation)
    values (cid, i, left(q->>'question_text', 1000), case when jsonb_typeof(q->'options') = 'object' then q->'options' end,
            left(q->>'answer', 200), coalesce(q->'accept', '[]'::jsonb), left(q->>'explanation', 1000));
    i := i + 1;
  end loop;
  return cid;
end $$;

-- Everything one player needs to play or view a challenge (never the answers to unanswered questions).
create or replace function public.challenge_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c challenges;
  other uuid;
  result jsonb;
begin
  perform _expire_challenges();
  select * into c from challenges where id = p_id;
  if c.id is null or uid not in (c.challenger, c.opponent) then raise exception 'challenge not found'; end if;
  other := case when uid = c.challenger then c.opponent else c.challenger end;
  select jsonb_build_object(
    'id', c.id, 'qtype', c.qtype, 'title', c.title, 'n', c.n, 'status', c.status,
    'created_at', c.created_at, 'expires_at', c.expires_at, 'winner', c.winner,
    'i_am', case when uid = c.challenger then 'challenger' else 'opponent' end,
    'me', jsonb_build_object('id', uid,
      'done', case when uid = c.challenger then c.challenger_done_at is not null else c.opponent_done_at is not null end,
      'score', case when uid = c.challenger then c.challenger_score else c.opponent_score end,
      'ms', case when uid = c.challenger then c.challenger_ms else c.opponent_ms end),
    'them', jsonb_build_object('id', other,
      'name', (select coalesce(nullif(trim(display_name), ''), nullif(split_part(trim(full_name), ' ', 1), ''), username) from profiles where id = other),
      'avatar_url', (select avatar_url from profiles where id = other),
      'done', case when uid = c.challenger then c.opponent_done_at is not null else c.challenger_done_at is not null end,
      'answered', (select count(*) from challenge_answers a where a.challenge_id = c.id and a.user_id = other),
      'score', case when c.status = 'done' then (case when uid = c.challenger then c.opponent_score else c.challenger_score end) end),
    'questions', (select jsonb_agg(jsonb_build_object(
        'idx', q.idx, 'question_text', q.question_text, 'options', q.options,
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

-- Checks one answer. Returns whether it was right, plus the right answer and explanation.
create or replace function public.challenge_answer(p_id uuid, p_idx int, p_answer text, p_ms int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c challenges;
  q challenge_questions;
  ok boolean;
  ans text := left(coalesce(p_answer, ''), 200);
  prev challenge_answers;
begin
  perform _expire_challenges();
  select * into c from challenges where id = p_id;
  if c.id is null or uid not in (c.challenger, c.opponent) then raise exception 'challenge not found'; end if;
  if c.status <> 'open' then raise exception 'this challenge has finished'; end if;
  if (uid = c.challenger and c.challenger_done_at is not null) or (uid = c.opponent and c.opponent_done_at is not null) then
    raise exception 'you have already finished';
  end if;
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
  insert into challenge_answers (challenge_id, user_id, idx, answer, correct, ms)
  values (p_id, uid, p_idx, ans, ok, greatest(0, least(coalesce(p_ms, 0), 600000)));
  return jsonb_build_object('correct', ok, 'right_answer', q.answer, 'explanation', q.explanation);
end $$;

-- Finishes your turn. When both have finished, decides the winner (more right answers; if tied, faster
-- total time) and gives the winner +20 bonus XP. Returns the challenge as challenge_get() does.
create or replace function public.challenge_finish(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c challenges;
  sc int;
  tm int;
  w uuid;
begin
  perform _expire_challenges();
  select * into c from challenges where id = p_id for update;
  if c.id is null or uid not in (c.challenger, c.opponent) then raise exception 'challenge not found'; end if;
  select count(*) filter (where correct), coalesce(sum(ms), 0) into sc, tm from challenge_answers where challenge_id = p_id and user_id = uid;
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
        insert into xp_log (user_id, xp, course_id, kind) values (w, 20, c.course_id, 'challenge_win');
        update profiles set xp = coalesce(xp, 0) + 20 where id = w;
      end if;
    end if;
  end if;
  return challenge_get(p_id);
end $$;

-- The opponent can say no.
create or replace function public.challenge_decline(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update challenges set status = 'declined'
  where id = p_id and opponent = auth.uid() and status = 'open' and opponent_done_at is null;
$$;

-- Your challenges (newest first) with the other player's name and photo.
create or replace function public.my_challenges() returns table (
  id uuid, i_am text, other_id uuid, other_name text, other_avatar text, status text, title text, n int,
  my_done boolean, their_done boolean, my_score int, their_score int, winner uuid, created_at timestamptz, expires_at timestamptz
) language plpgsql security definer set search_path = public as $$
begin
  perform _expire_challenges();
  return query
  select c.id,
    case when c.challenger = auth.uid() then 'challenger' else 'opponent' end,
    o.id, coalesce(nullif(trim(o.display_name), ''), nullif(split_part(trim(o.full_name), ' ', 1), ''), o.username), o.avatar_url,
    c.status, c.title, c.n,
    case when c.challenger = auth.uid() then c.challenger_done_at is not null else c.opponent_done_at is not null end,
    case when c.challenger = auth.uid() then c.opponent_done_at is not null else c.challenger_done_at is not null end,
    case when c.challenger = auth.uid() then c.challenger_score else c.opponent_score end,
    case when c.status = 'done' then (case when c.challenger = auth.uid() then c.opponent_score else c.challenger_score end) end,
    c.winner, c.created_at, c.expires_at
  from challenges c
  join profiles o on o.id = case when c.challenger = auth.uid() then c.opponent else c.challenger end
  where auth.uid() in (c.challenger, c.opponent) and c.created_at > now() - interval '30 days'
  order by c.created_at desc
  limit 30;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public._expire_challenges()', 'public.create_challenge(uuid, text, uuid, text, jsonb)', 'public.challenge_get(uuid)',
    'public.challenge_answer(uuid, int, text, int)', 'public.challenge_finish(uuid)', 'public.challenge_decline(uuid)',
    'public.my_challenges()'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public._expire_challenges() from authenticated;

-- ---------- Live play: private Realtime channels ----------
-- "user:<id>"      : that student's online status and challenge invites. Readable/writable by the student and their buddies.
-- "challenge:<id>" : live progress during a challenge. Only its two players.
create or replace function public._rt_allowed(topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when topic ~ '^user:[0-9a-f-]{36}$' then
      split_part(topic, ':', 2)::uuid = auth.uid() or are_friends(auth.uid(), split_part(topic, ':', 2)::uuid)
    when topic ~ '^challenge:[0-9a-f-]{36}$' then
      exists (select 1 from challenges c where c.id = split_part(topic, ':', 2)::uuid and auth.uid() in (c.challenger, c.opponent))
    else false
  end
$$;
revoke execute on function public._rt_allowed(text) from public, anon;
grant execute on function public._rt_allowed(text) to authenticated;

drop policy if exists "passpal realtime read" on realtime.messages;
create policy "passpal realtime read" on realtime.messages for select to authenticated using (public._rt_allowed(realtime.topic()));
drop policy if exists "passpal realtime write" on realtime.messages;
create policy "passpal realtime write" on realtime.messages for insert to authenticated with check (public._rt_allowed(realtime.topic()));

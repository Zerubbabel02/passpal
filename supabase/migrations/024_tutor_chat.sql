-- PassPal 024: tutor chat, offer cards, ratings and stats, reports and blocks, online rooms.
-- Only adds things, so the app that is live now keeps working. 025 runs after the new code is live.

-- ---------- Bookings: real details instead of a typed message ----------
alter table public.bookings
  add column if not exists mode text check (mode in ('in_person', 'online')),
  add column if not exists preferred_at timestamptz,
  add column if not exists expires_at timestamptz default (now() + interval '3 days'), -- no agreement by then: the request expires
  add column if not exists agreed_at timestamptz,   -- the student accepted an offer
  add column if not exists starts_at timestamptz,
  add column if not exists minutes int,
  add column if not exists place text,
  add column if not exists done_at timestamptz,     -- the tutor tapped Done
  add column if not exists confirmed_at timestamptz, -- the student said it happened (or 48 hours passed)
  add column if not exists chat_locked_at timestamptz, -- read-only from here, deleted 90 days later
  add column if not exists first_reply_at timestamptz, -- for "usually replies in"
  add column if not exists last_message_at timestamptz,
  add column if not exists student_read_at timestamptz,
  add column if not exists tutor_read_at timestamptz,
  add column if not exists cancelled_by uuid,
  add column if not exists against_tutor boolean not null default false, -- an admin found a no-show or a fault
  add column if not exists meet_url text check (meet_url ~ '^https://meet\.google\.com/[a-z0-9-]{3,40}$'),
  add column if not exists room_name text,
  add column if not exists room_url text,
  add column if not exists room_log jsonb,
  add column if not exists student_joined_at timestamptz,
  add column if not exists tutor_joined_at timestamptz;
create index if not exists bookings_tick on public.bookings (status, starts_at);

-- Stopping tutoring keeps the record, so sessions, chats and ratings survive and ratings can't be wiped by leaving.
alter table public.tutors add column if not exists left_at timestamptz;
grant insert (left_at), update (left_at) on public.tutors to authenticated;

-- ---------- Offers ----------
create table if not exists public.booking_offers (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  starts_at timestamptz not null,
  minutes int not null check (minutes between 15 and 480),
  mode text not null check (mode in ('in_person', 'online')),
  place text check (char_length(place) <= 120),
  amount int not null default 0 check (amount between 0 and 1000000),
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'replaced', 'closed')),
  created_at timestamptz not null default now()
);
create index if not exists booking_offers_booking on public.booking_offers (booking_id, created_at);
alter table public.booking_offers enable row level security;
create or replace function public.in_booking(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from bookings where id = b and auth.uid() in (student_id, tutor_id))
$$;
revoke execute on function public.in_booking(uuid) from public, anon;
grant execute on function public.in_booking(uuid) to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'booking_offers' and policyname = 'offers read') then
    create policy "offers read" on public.booking_offers for select using (public.in_booking(booking_id));
  end if;
end $$;
grant select on public.booking_offers to authenticated;

-- ---------- Messages: everything goes in through the server, which masks contact details first ----------
create table if not exists public.booking_messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null, -- null: a line from PassPal
  kind text not null default 'text' check (kind in ('text', 'offer', 'share', 'system')),
  body text check (char_length(body) <= 2000),
  masked boolean not null default false,
  offer_id uuid references public.booking_offers(id) on delete set null,
  handout_id uuid references public.handouts(id) on delete set null,
  set_id uuid references public.handout_sets(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists booking_messages_booking on public.booking_messages (booking_id, created_at);
alter table public.booking_messages enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'booking_messages' and policyname = 'messages read') then
    create policy "messages read" on public.booking_messages for select using (public.in_booking(booking_id));
  end if;
end $$;
grant select on public.booking_messages to authenticated;

-- The first message of requests already open or agreed becomes the start of their chat.
insert into public.booking_messages (booking_id, sender_id, body, created_at)
select b.id, b.student_id, left(b.message, 2000), b.created_at from public.bookings b
where b.status in ('requested', 'accepted') and b.message is not null
  and not exists (select 1 from public.booking_messages m where m.booking_id = b.id);

-- ---------- Ratings ----------
create table if not exists public.tutor_ratings (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid unique references public.bookings(id) on delete set null,
  tutor_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text check (char_length(comment) <= 400),
  comment_removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tutor_ratings_tutor on public.tutor_ratings (tutor_id, created_at desc);
alter table public.tutor_ratings enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'tutor_ratings' and policyname = 'ratings own') then
    create policy "ratings own" on public.tutor_ratings for select using (student_id = auth.uid());
  end if;
end $$;
grant select on public.tutor_ratings to authenticated;

-- ---------- Reports and blocks ----------
create table if not exists public.booking_reports (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete set null,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  against_id uuid references public.profiles(id) on delete set null,
  kind text not null default 'report' check (kind in ('report', 'problem')),
  reason text not null check (char_length(reason) between 3 and 1000),
  status text not null default 'open' check (status in ('open', 'closed')),
  outcome text,
  closed_at timestamptz,
  closed_by uuid,
  created_at timestamptz not null default now()
);
alter table public.booking_reports enable row level security; -- no student access: the server and admins only

create table if not exists public.user_blocks (
  blocker uuid not null references public.profiles(id) on delete cascade,
  blocked uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
alter table public.user_blocks enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'user_blocks' and policyname = 'blocks own') then
    create policy "blocks own" on public.user_blocks for select using (blocker = auth.uid());
  end if;
end $$;
grant select on public.user_blocks to authenticated;

-- ---------- Live updates: only the two people in a booking may join its channel ----------
create or replace function public._rt_allowed(topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when topic ~ '^user:[0-9a-f-]{36}$' then
      split_part(topic, ':', 2)::uuid = auth.uid() or are_friends(auth.uid(), split_part(topic, ':', 2)::uuid)
    when topic ~ '^challenge:[0-9a-f-]{36}$' then
      exists (select 1 from challenges c where c.id = split_part(topic, ':', 2)::uuid and auth.uid() in (c.challenger, c.opponent))
    when topic ~ '^booking:[0-9a-f-]{36}$' then
      exists (select 1 from bookings b where b.id = split_part(topic, ':', 2)::uuid and auth.uid() in (b.student_id, b.tutor_id))
    else false
  end
$$;

-- ---------- Tutor numbers ----------
-- Only a student's latest rating of a tutor counts. Rating, percentages and the bars stay hidden until 5 ratings.
-- score: an adjusted rating, so one 5-star rating can't outrank 40 ratings at 4.8.
create or replace function public.tutor_stats(p_ids uuid[])
returns table (tutor_id uuid, ratings int, average numeric, stars int[], sessions int, completed_pct int, satisfied_pct int, reply_minutes int, score numeric)
language sql stable security definer set search_path = public as $$
  with latest as (
    select distinct on (r.tutor_id, r.student_id) r.tutor_id, r.stars from tutor_ratings r
    where r.tutor_id = any(p_ids) order by r.tutor_id, r.student_id, r.created_at desc
  ), rated as (
    select l.tutor_id, count(*)::int n, avg(l.stars) a, sum(l.stars) s,
      array[count(*) filter (where l.stars = 1), count(*) filter (where l.stars = 2), count(*) filter (where l.stars = 3),
            count(*) filter (where l.stars = 4), count(*) filter (where l.stars = 5)]::int[] bars,
      count(*) filter (where l.stars >= 4)::int happy
    from latest l group by l.tutor_id
  ), work as (
    select b.tutor_id,
      count(*) filter (where b.agreed_at is not null)::int agreed,
      count(*) filter (where b.status = 'completed' and b.confirmed_at is not null and not b.against_tutor)::int finished,
      count(*) filter (where b.against_tutor or (b.status = 'cancelled' and b.agreed_at is not null and b.cancelled_by = b.tutor_id))::int failed
    from bookings b where b.tutor_id = any(p_ids) group by b.tutor_id
  ), reply as (
    select x.tutor_id, percentile_cont(0.5) within group (order by x.mins) m, count(*) c from (
      select b.tutor_id, extract(epoch from b.first_reply_at - b.created_at) / 60 mins,
        row_number() over (partition by b.tutor_id order by b.created_at desc) rn
      from bookings b where b.tutor_id = any(p_ids) and b.first_reply_at is not null
    ) x where x.rn <= 20 group by x.tutor_id
  )
  select t.id, coalesce(r.n, 0),
    case when r.n >= 5 then round(r.a, 1) end,
    case when r.n >= 5 then r.bars end,
    coalesce(w.agreed, 0),
    case when r.n >= 5 and coalesce(w.finished, 0) + coalesce(w.failed, 0) > 0 then round(100.0 * w.finished / (w.finished + w.failed))::int end,
    case when r.n >= 5 then round(100.0 * r.happy / r.n)::int end,
    case when p.c >= 3 then round(p.m)::int end,
    round((coalesce(r.s, 0) + 5 * 4.2) / (coalesce(r.n, 0) + 5), 3)
  from unnest(p_ids) t(id)
  left join rated r on r.tutor_id = t.id left join work w on w.tutor_id = t.id left join reply p on p.tutor_id = t.id
$$;
revoke execute on function public.tutor_stats(uuid[]) from public, anon;
grant execute on function public.tutor_stats(uuid[]) to authenticated;

-- Written comments on a tutor's profile, once the numbers show.
create or replace function public.tutor_reviews(p_tutor uuid)
returns table (stars int, comment text, name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.stars, r.comment, coalesce(nullif(p.display_name, ''), split_part(coalesce(p.full_name, 'A student'), ' ', 1)), r.created_at
  from tutor_ratings r join profiles p on p.id = r.student_id
  where r.tutor_id = p_tutor and r.comment is not null and r.comment_removed_at is null
    and (select count(distinct x.student_id) from tutor_ratings x where x.tutor_id = p_tutor) >= 5
  order by r.created_at desc limit 10
$$;
revoke execute on function public.tutor_reviews(uuid) from public, anon;
grant execute on function public.tutor_reviews(uuid) to authenticated;

-- My sessions: the last message and how many are unread, per booking.
create or replace function public.my_chats()
returns table (booking_id uuid, last_body text, last_kind text, last_at timestamptz, unread int)
language sql stable security definer set search_path = public as $$
  select b.id, l.body, l.kind, l.created_at,
    (select count(*)::int from booking_messages m where m.booking_id = b.id and m.sender_id is distinct from auth.uid()
       and m.created_at > coalesce(case when b.tutor_id = auth.uid() then b.tutor_read_at else b.student_read_at end, 'epoch'))
  from bookings b
  left join lateral (select m.body, m.kind, m.created_at from booking_messages m where m.booking_id = b.id order by m.created_at desc limit 1) l on true
  where auth.uid() in (b.student_id, b.tutor_id)
$$;
revoke execute on function public.my_chats() from public, anon;
grant execute on function public.my_chats() to authenticated;

-- Chats with a message nobody opened for 15 minutes, for the email fallback (server only).
create or replace function public.chats_to_email()
returns table (booking_id uuid, to_user uuid, email text, from_name text)
language sql stable security definer set search_path = public as $$
  select distinct on (b.id, t.uid) b.id, t.uid, p.email,
    coalesce(nullif(s.display_name, ''), split_part(coalesce(s.full_name, 'Someone'), ' ', 1))
  from bookings b
  cross join lateral (values (b.student_id, b.student_read_at), (b.tutor_id, b.tutor_read_at)) t(uid, read_at)
  join booking_messages m on m.booking_id = b.id and m.sender_id is not null and m.sender_id <> t.uid
    and m.created_at > coalesce(t.read_at, 'epoch') and m.created_at between now() - interval '1 day' and now() - interval '15 minutes'
  join profiles p on p.id = t.uid join profiles s on s.id = m.sender_id
  where p.email is not null
    and not exists (select 1 from notify_sent n where n.user_id = t.uid and n.key = 'chatmail:' || b.id and n.sent_at > now() - interval '6 hours')
  order by b.id, t.uid, m.created_at desc limit 50
$$;
revoke execute on function public.chats_to_email() from public, anon, authenticated;

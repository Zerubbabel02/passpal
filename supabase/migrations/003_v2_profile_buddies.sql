-- PassPal 003: v2 profile, prefs, practice days and study buddies (already applied to the live database).
-- Reconstructed from the handoff; the PDF cut off long lines.

alter table public.profiles
  add column if not exists username text,
  add column if not exists display_name text,
  add column if not exists avatar_url text,
  add column if not exists xp int default 0,
  add column if not exists theme text default 'auto',
  add column if not exists accent text default 'green',
  add column if not exists kiki_tone text default 'chill',
  add column if not exists greetings_on boolean default true,
  add column if not exists sound_on boolean default false,
  add column if not exists reminder_on boolean default true;

update public.profiles
  set username = lower(regexp_replace(coalesce(split_part(email, '@', 1), 'user'), '[^a-zA-Z0-9_]', '', 'g')) || '_' || substr(id::text, 1, 4)
  where username is null;
create unique index if not exists profiles_username_key on public.profiles (lower(username));

create or replace function public.handle_new_user() returns trigger as $$
begin
  insert into public.profiles (id, email, username)
  values (new.id, new.email,
    lower(regexp_replace(coalesce(split_part(new.email, '@', 1), 'user'), '[^a-zA-Z0-9_]', '', 'g')) || '_' || substr(new.id::text, 1, 4));
  return new;
end; $$ language plpgsql security definer set search_path = public;

alter table public.library_items add column if not exists uploader_name text;

create table if not exists public.practice_days (
  user_id uuid references public.profiles(id) on delete cascade,
  day date,
  seconds int default 0,
  primary key (user_id, day)
);
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid references public.profiles(id) on delete cascade,
  addressee uuid references public.profiles(id) on delete cascade,
  status text default 'pending',
  created_at timestamptz default now(),
  unique (requester, addressee)
);
create table if not exists public.buddy_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  kind text,
  text text,
  created_at timestamptz default now()
);
create table if not exists public.cheers (
  event_id uuid references public.buddy_events(id) on delete cascade,
  from_user uuid references public.profiles(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (event_id, from_user)
);

create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.friendships f where f.status = 'accepted'
    and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a)))
$$;
grant execute on function public.are_friends(uuid, uuid) to authenticated;

alter table public.practice_days enable row level security;
alter table public.friendships enable row level security;
alter table public.buddy_events enable row level security;
alter table public.cheers enable row level security;

create policy "days read own or friends" on public.practice_days for select
  using (user_id = auth.uid() or public.are_friends(auth.uid(), user_id));
create policy "days write own" on public.practice_days for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "friendships read" on public.friendships for select
  using (auth.uid() in (requester, addressee));
create policy "friendships request" on public.friendships for insert
  with check (auth.uid() = requester and requester <> addressee);
create policy "friendships respond" on public.friendships for update
  using (auth.uid() = addressee);
create policy "friendships remove" on public.friendships for delete
  using (auth.uid() in (requester, addressee));
create policy "events read own or friends" on public.buddy_events for select
  using (user_id = auth.uid() or public.are_friends(auth.uid(), user_id));
create policy "events write own" on public.buddy_events for insert
  with check (user_id = auth.uid());
create policy "events delete own" on public.buddy_events for delete
  using (user_id = auth.uid());
create policy "cheers read" on public.cheers for select
  using (from_user = auth.uid() or exists (select 1 from public.buddy_events e where e.id = event_id and e.user_id = auth.uid()));
create policy "cheers give" on public.cheers for insert
  with check (from_user = auth.uid() and exists (select 1 from public.buddy_events e where e.id = event_id and public.are_friends(auth.uid(), e.user_id)));

-- Safe view: other people only see these columns, and only for yourself, friends,
-- pending requests, tutors and booking partners. (004 recreates it with more columns.)
create or replace view public.public_profiles as
select p.id, p.full_name, p.display_name, p.username, p.avatar_url, p.streak_count, p.streak_best, p.last_practiced_date
from public.profiles p
where p.id = auth.uid()
  or public.are_friends(auth.uid(), p.id)
  or exists (select 1 from public.friendships f where (f.requester = auth.uid() and f.addressee = p.id) or (f.addressee = auth.uid() and f.requester = p.id))
  or exists (select 1 from public.tutors t where t.id = p.id)
  or exists (select 1 from public.bookings b where (b.student_id = auth.uid() and b.tutor_id = p.id) or (b.tutor_id = auth.uid() and b.student_id = p.id));
grant select on public.public_profiles to authenticated;

create or replace function public.find_profile(u text)
returns table (id uuid, display_name text, full_name text, username text, avatar_url text)
language sql security definer set search_path = public as $$
  select id, display_name, full_name, username, avatar_url from public.profiles where lower(username) = lower(trim(u)) limit 1
$$;
grant execute on function public.find_profile(text) to authenticated;

insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict (id) do nothing;
create policy "avatars public read" on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars own update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

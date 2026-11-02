-- Security audit, 2 Nov 2026. Closes small gaps without changing what honest students can do. Safe to re-run.

-- Friendship and admin checks only answer for the person asking. Every caller in policies, the view and the
-- functions passes the signed-in student's own id.
create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.uid() in (a, b), false) and exists (select 1 from public.friendships f where f.status = 'accepted'
    and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a)))
$$;

create or replace function public.is_admin(u uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(u = auth.uid(), false) and exists (select 1 from public.admins where user_id = u);
$$;

-- Functions nobody signed out needs, and trigger functions nobody needs to call (triggers still fire).
revoke execute on function public.are_friends(uuid, uuid) from public, anon;
revoke execute on function public.can_see_item(public.library_items) from public, anon;
revoke execute on function public._booking_guard() from public, anon, authenticated;
revoke execute on function public._course_school() from public, anon, authenticated;
revoke execute on function public.courses_daily_limit() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.profile_courses_classify() from public, anon, authenticated;
alter function public._norm(text) set search_path = pg_catalog;

-- Privileges row rules don't cover, and write access signed-out visitors never use.
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
revoke insert, update, delete on all tables in schema public from anon;

-- Anything added later starts closed to signed-out visitors. Signed-in access still comes from the defaults.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
alter default privileges for role postgres revoke execute on functions from public;

-- The 25-a-day course limit counts created_at, so students may no longer choose it. These are the columns addCourse.ts sends.
revoke insert on public.courses from anon, authenticated;
grant insert (code, name, created_by, school_id) on public.courses to authenticated;

-- Class roles: your own, or all of them for admins. Others' names reach the app through class_team().
alter policy "class roles read" on public.class_roles using (user_id = auth.uid() or public.is_admin());
revoke select on public.course_classes from anon, authenticated;

-- New accounts no longer get a username made from their email address.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  -- app metadata is set by Supabase itself; students cannot write it.
  from_google boolean := coalesce(new.raw_app_meta_data->>'provider', 'email') = 'google';
  v_name text;
  v_photo text;
  v_base text := 'student';
begin
  if from_google then
    v_name := left(nullif(trim(coalesce(meta->>'full_name', meta->>'name', '')), ''), 80);
    v_photo := nullif(coalesce(meta->>'avatar_url', meta->>'picture', ''), '');
    if v_photo !~ '^https://[a-z0-9-]+\.googleusercontent\.com/' then v_photo := null; end if;
  end if;
  begin
    insert into public.profiles (id, email, username, full_name, display_name, avatar_url)
    values (new.id, new.email, v_base || '_' || substr(new.id::text, 1, 4), v_name, split_part(v_name, ' ', 1), v_photo);
  exception when unique_violation then
    -- Username taken: use more of the user id.
    insert into public.profiles (id, email, username, full_name, display_name, avatar_url)
    values (new.id, new.email, v_base || '_' || replace(substr(new.id::text, 1, 13), '-', ''), v_name, split_part(v_name, ' ', 1), v_photo)
    on conflict (id) do nothing;
  end;
  return new;
end; $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- A profile photo is our own storage, a Google photo, or Kiki, so a picture can't be a tracker on someone else's server.
-- Existing rows all pass; NOT VALID only skips re-checking them.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_avatar_ok') then
    alter table public.profiles add constraint profiles_avatar_ok check (avatar_url is null or avatar_url = 'kiki'
      or avatar_url ~ '^https://(xaktmsusidtwvlydnjmb\.supabase\.co/storage/v1/object/public/avatars/|[a-z0-9-]+\.googleusercontent\.com/)') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_names_len') then
    alter table public.profiles add constraint profiles_names_len check (char_length(full_name) <= 120 and char_length(display_name) <= 80 and char_length(username) <= 40) not valid;
  end if;
end $$;

-- Daily limits on anything that costs money per use (AI, video rooms), per student, per Nigerian day.
-- Only the server may touch them: no policies, and no grants to students.
create table if not exists public.usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null,
  n int not null default 0,
  primary key (user_id, day, kind)
);
alter table public.usage_daily enable row level security;
revoke all on public.usage_daily from public, anon, authenticated;

-- Counts one use and says whether it was within the limit. Two requests at once can't both take the last one.
create or replace function public.take_quota(p_user uuid, p_kind text, p_limit int) returns boolean
language plpgsql security definer set search_path = public as $$
declare got int;
begin
  insert into public.usage_daily as u (user_id, day, kind, n)
  values (p_user, (now() at time zone 'Africa/Lagos')::date, p_kind, 1)
  on conflict (user_id, day, kind) do update set n = u.n + 1 where u.n < p_limit
  returning n into got;
  return got is not null;
end; $$;
revoke execute on function public.take_quota(uuid, text, int) from public, anon, authenticated;
grant execute on function public.take_quota(uuid, text, int) to service_role;

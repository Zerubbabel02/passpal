-- 017: a short bio on profiles (shown on a buddy's profile card), the school's short name for buddy cards,
-- and people search for adding a buddy (from 3 letters, at most 5 results, only picture, name, username,
-- school and level; any school: the other person still decides to accept). Safe to re-run.

alter table public.profiles add column if not exists bio text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_bio_len') then
    alter table public.profiles add constraint profiles_bio_len check (bio is null or char_length(bio) <= 120);
  end if;
end $$;
grant select (bio), update (bio) on public.profiles to authenticated;

-- Same people as before (yourself, buddies, requests, tutors, tutoring sessions), now with bio and school.
create or replace view public.public_profiles with (security_barrier = true) as
 select p.id, p.full_name, p.display_name, p.username, p.avatar_url, p.streak_count, p.streak_best, p.last_practiced_date,
   p.xp, p.department, p.level, p.bio, (select s.short from public.schools s where s.id = p.school_id) as school_short
   from public.profiles p
  where p.id = auth.uid() or are_friends(auth.uid(), p.id)
     or exists (select 1 from public.friendships f where f.requester = auth.uid() and f.addressee = p.id or f.addressee = auth.uid() and f.requester = p.id)
     or exists (select 1 from public.tutors t where t.id = p.id)
     or exists (select 1 from public.bookings b where b.student_id = auth.uid() and b.tutor_id = p.id or b.tutor_id = auth.uid() and b.student_id = p.id);
grant select on public.public_profiles to authenticated;

-- People search for "Add a buddy": username first (exact, then starts with), then names.
create or replace function public.search_people(q text)
returns table (id uuid, name text, username text, avatar_url text, school text, level text)
language sql stable security definer set search_path = public as $$
  with t as (select regexp_replace(lower(trim(coalesce(q, ''))), '^@|[%\\]', '', 'g') as s)
  select p.id, coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.display_name), ''), '@' || p.username) as name,
         p.username, p.avatar_url, (select sc.short from public.schools sc where sc.id = p.school_id) as school, p.level
    from public.profiles p, t
   where auth.uid() is not null and char_length(t.s) >= 3 and p.id <> auth.uid() and p.username is not null
     and (lower(p.username) like t.s || '%' or lower(coalesce(p.full_name, '')) like '%' || t.s || '%' or lower(coalesce(p.display_name, '')) like '%' || t.s || '%')
   order by lower(p.username) = t.s desc, lower(p.username) like t.s || '%' desc, 2
   limit 5
$$;
revoke all on function public.search_people(text) from public, anon;
grant execute on function public.search_people(text) to authenticated;

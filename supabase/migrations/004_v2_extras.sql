-- PassPal 004: extras the v2 redesign blueprint needs. NEW - run this once in the Supabase SQL Editor.
-- Safe to run more than once, and safe for the live v1 app (it only adds things).

-- 1. Exam dates per course (powers "Exams in 5 days" greetings and the course countdown).
alter table public.profile_courses add column if not exists exam_date date;

-- 2. Students can add a course that is not in the list yet ("+ Add" in onboarding and My courses).
alter table public.courses add column if not exists created_by uuid references public.profiles(id) on delete set null;
drop policy if exists "signed-in users can add courses" on public.courses;
create policy "signed-in users can add courses" on public.courses for insert to authenticated
  with check (created_by = auth.uid());

-- 3. Recreate the safe public view with a fixed, known column list (adds xp, department, level).
drop view if exists public.public_profiles;
create view public.public_profiles as
select p.id, p.full_name, p.display_name, p.username, p.avatar_url,
       p.streak_count, p.streak_best, p.last_practiced_date, p.xp, p.department, p.level
from public.profiles p
where p.id = auth.uid()
  or public.are_friends(auth.uid(), p.id)
  or exists (select 1 from public.friendships f where (f.requester = auth.uid() and f.addressee = p.id) or (f.addressee = auth.uid() and f.requester = p.id))
  or exists (select 1 from public.tutors t where t.id = p.id)
  or exists (select 1 from public.bookings b where (b.student_id = auth.uid() and b.tutor_id = p.id) or (b.tutor_id = auth.uid() and b.student_id = p.id));
-- SECURITY FIX: Supabase gives new views full insert/update/delete rights to everyone, and this view runs
-- as its owner (who skips RLS), so anyone could edit or delete other people's profiles through it.
-- Now only signed-in students can read it, and nobody can write through it.
alter view public.public_profiles set (security_barrier = true);
revoke all on public.public_profiles from anon, authenticated, public;
grant select on public.public_profiles to authenticated;

-- Same for the username lookup used by "Add a buddy".
revoke execute on function public.find_profile(text) from anon, public;
grant execute on function public.find_profile(text) to authenticated;

-- 4. Let people remove their own avatar file.
drop policy if exists "avatars own delete" on storage.objects;
create policy "avatars own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- PassPal 012: class reps and the School library.
-- Each class (school + department + level, for one academic session) has one class rep and up to two
-- assistants, approved by an admin from the proof they send. Only they (and admins) add to the School
-- library, and they can hide anything in their class at once; every action is logged and admins can restore.
-- Safe for the app that is live now: it only adds things. Migration 013 (run when the new app goes live)
-- then stops students adding to the shared library directly.

-- ---------- Class roles ----------
create table if not exists public.class_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  level text not null,
  session text not null check (session ~ '^\d{4}/\d{4}$'),
  role text not null check (role in ('rep', 'assistant')),
  status text not null default 'active' check (status in ('active', 'ended')),
  approved_by uuid references public.profiles(id) on delete set null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null default now() + interval '12 months',
  created_at timestamptz not null default now()
);
create index if not exists class_roles_class on public.class_roles (school_id, department_id, level) where status = 'active';
alter table public.class_roles enable row level security;
revoke insert, update, delete on public.class_roles from anon, authenticated;
-- Students can see who their class reps are.
drop policy if exists "class roles read" on public.class_roles;
create policy "class roles read" on public.class_roles for select to authenticated using (true);

-- Is this student (still) a class rep or assistant for that class? Powers last one session (12 months).
create or replace function public.is_class_rep(u uuid, p_school uuid, p_department uuid, p_level text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from class_roles r where r.user_id = u and r.status = 'active' and r.ends_at > now()
                  and r.school_id = p_school and r.department_id = p_department and r.level = p_level);
$$;
revoke execute on function public.is_class_rep(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.is_class_rep(uuid, uuid, uuid, text) to authenticated;

-- ---------- Applications ----------
-- Any proof works: a school ID card, an appointment letter, a screenshot of the class WhatsApp group they run...
-- Files go to the private "proofs" bucket, in a folder named after the student; only they and admins can open them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proofs', 'proofs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "proofs upload own" on storage.objects;
create policy "proofs upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "proofs read own" on storage.objects;
create policy "proofs read own" on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

create table if not exists public.rep_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  level text not null,
  session text not null check (session ~ '^\d{4}/\d{4}$'),
  role text not null check (role in ('rep', 'assistant')),
  note text check (length(note) <= 1000),
  proofs text[] not null default '{}' check (cardinality(proofs) between 1 and 6),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reason text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists rep_applications_one_pending on public.rep_applications (user_id) where status = 'pending';
alter table public.rep_applications enable row level security;
revoke update on public.rep_applications from anon, authenticated;
drop policy if exists "applications read" on public.rep_applications;
create policy "applications read" on public.rep_applications for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "applications send" on public.rep_applications;
create policy "applications send" on public.rep_applications for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and reviewed_by is null and reason is null
              and not exists (select 1 from unnest(proofs) p where p not like auth.uid()::text || '/%'));
drop policy if exists "applications withdraw" on public.rep_applications;
create policy "applications withdraw" on public.rep_applications for delete using (user_id = auth.uid() and status = 'pending');

-- ---------- The School library ----------
alter table public.library_items add column if not exists school_id uuid references public.schools(id);
alter table public.library_items add column if not exists department_id uuid references public.departments(id);
alter table public.library_items add column if not exists level text;
alter table public.library_items add column if not exists session text;
alter table public.library_items add column if not exists file_id uuid references public.files(id) on delete set null;
alter table public.library_items add column if not exists status text not null default 'active';
alter table public.library_items add column if not exists uploader_role text;
alter table public.library_items add column if not exists hidden_by uuid references public.profiles(id) on delete set null;
alter table public.library_items add column if not exists hidden_at timestamptz;
alter table public.library_items add column if not exists hidden_reason text;
alter table public.library_items drop constraint if exists library_items_status_check;
alter table public.library_items add constraint library_items_status_check check (status in ('active', 'hidden', 'removed'));
alter table public.library_items drop constraint if exists library_items_uploader_role_check;
alter table public.library_items add constraint library_items_uploader_role_check check (uploader_role in ('rep', 'assistant', 'admin', 'student'));
-- Items shared before this change came from students.
update public.library_items li set uploader_role = 'student',
  school_id = coalesce(li.school_id, (select p.school_id from public.profiles p where p.id = li.uploaded_by)),
  department_id = coalesce(li.department_id, (select p.department_id from public.profiles p where p.id = li.uploaded_by)),
  level = coalesce(li.level, (select p.level from public.profiles p where p.id = li.uploaded_by))
 where li.uploader_role is null;
-- The same file only once per school library ("This is already in the library").
create unique index if not exists library_items_school_file on public.library_items (school_id, file_id) where file_id is not null and status <> 'removed';
create index if not exists library_items_class on public.library_items (school_id, department_id, level, status);

-- Who can see what: students see their own school's library. Hidden items stay visible only to that class's
-- reps and to admins (so they can be restored).
create or replace function public.can_see_item(i public.library_items) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when i.status = 'active' then i.school_id is null or i.school_id = (select school_id from profiles where id = auth.uid()) or public.is_admin()
    when i.status = 'hidden' then public.is_admin() or public.is_class_rep(auth.uid(), i.school_id, i.department_id, i.level)
    else public.is_admin() end;
$$;
drop policy if exists "library items are public read" on public.library_items;
drop policy if exists "library items read" on public.library_items;
create policy "library items read" on public.library_items for select to authenticated using (public.can_see_item(library_items));

-- Every add, hide, restore and removal, with who did it and why.
create table if not exists public.library_moderation (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.library_items(id) on delete cascade,
  action text not null check (action in ('add', 'hide', 'restore', 'remove')),
  by_user uuid references public.profiles(id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);
alter table public.library_moderation enable row level security;
revoke insert, update, delete on public.library_moderation from anon, authenticated;
drop policy if exists "moderation read" on public.library_moderation;
create policy "moderation read" on public.library_moderation for select using (
  public.is_admin() or exists (select 1 from public.library_items li where li.id = item_id
    and public.is_class_rep(auth.uid(), li.school_id, li.department_id, li.level)));

-- Files in the School library can be opened by students of that school (and by admins and the class's reps).
create or replace function public.can_read_file(f uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from file_owners where file_id = f and user_id = auth.uid())
      or exists (select 1 from handout_shares s join handouts h on h.id = s.handout_id where h.file_id = f and s.to_user = auth.uid())
      or exists (select 1 from library_items li where li.file_id = f and public.can_see_item(li));
$$;

-- "Save to my library" on a School library item: your own copy (the same stored file, no extra space).
create or replace function public.save_school_item(p_item uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare li library_items; v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into li from library_items where id = p_item;
  if li.id is null or not public.can_see_item(li) or li.status <> 'active' then raise exception 'not_found'; end if;
  select id into v_id from handouts where user_id = auth.uid() and file_id is not distinct from li.file_id and title = li.title limit 1;
  if v_id is not null then return v_id; end if;
  if li.file_id is not null then insert into file_owners (file_id, user_id) values (li.file_id, auth.uid()) on conflict do nothing; end if;
  insert into handouts (user_id, course_id, title, extracted_text, file_id, item_type)
  values (auth.uid(), li.course_id, li.title, li.content, li.file_id,
          case when li.item_type in ('handout', 'past_question', 'notes') then li.item_type else 'handout' end)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.save_school_item(uuid) from public, anon;
grant execute on function public.save_school_item(uuid) to authenticated;

-- ---------- Admin: merge a requested school into the right one ----------
-- Its students move to the right school (keeping a department from the common list; a school-specific one is
-- picked again), and its courses move too unless the right school already has that course code.
create or replace function public.admin_merge_school(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if p_from = p_to then return; end if;
  update profiles p set school_id = p_to, school = (select short from schools where id = p_to),
         department_id = case when exists (select 1 from departments d where d.id = p.department_id and d.school_id is null) then p.department_id else null end
   where p.school_id = p_from;
  update courses c set school_id = p_to
   where c.school_id = p_from and not exists (select 1 from courses t where t.school_id = p_to
         and upper(regexp_replace(t.code, '\s+', '', 'g')) = upper(regexp_replace(c.code, '\s+', '', 'g')));
  update schools set status = 'rejected', merged_into = p_to where id = p_from;
end $$;
revoke execute on function public.admin_merge_school(uuid, uuid) from public, anon;
grant execute on function public.admin_merge_school(uuid, uuid) to authenticated;

-- ---------- Tutors can't mark themselves verified ----------
-- Only an admin (the admin screen, through the server) sets verification_status.
revoke insert, update on public.tutors from anon, authenticated;
grant insert (id, bio, hourly_rate, subjects) on public.tutors to authenticated;
grant update (id, bio, hourly_rate, subjects) on public.tutors to authenticated;

-- ---------- Who are this class's reps? ----------
-- First name + initial and photo of the active rep and assistants of a class, for the class rep page and the
-- School library ("Class rep: Ben A."). Students of that school (and admins) can ask; nobody sees emails.
create or replace function public.class_team(p_school uuid, p_department uuid, p_level text)
returns table (user_id uuid, role text, name text, avatar_url text, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.user_id, r.role,
         coalesce(nullif(trim(p.display_name), ''), nullif(split_part(trim(p.full_name), ' ', 1), ''), 'Class rep')
           || case when trim(coalesce(p.full_name, '')) like '% %' then ' ' || left(split_part(trim(p.full_name), ' ', 2), 1) || '.' else '' end,
         p.avatar_url, r.ends_at
    from class_roles r join profiles p on p.id = r.user_id
   where r.status = 'active' and r.ends_at > now()
     and r.school_id = p_school and r.department_id = p_department and r.level = p_level
     and (public.is_admin() or exists (select 1 from profiles me where me.id = auth.uid() and me.school_id = p_school))
   order by case r.role when 'rep' then 0 else 1 end, r.starts_at;
$$;
revoke execute on function public.class_team(uuid, uuid, text) from public, anon;
grant execute on function public.class_team(uuid, uuid, text) to authenticated;

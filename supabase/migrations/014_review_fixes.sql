-- PassPal 014: fixes from the review of 010-013, before go-live. Safe for the app that is live now.

-- 1. A handout that was used for a quiz or an essay can be deleted again: the quiz stays, the link is forgotten.
alter table public.cbt_sets drop constraint if exists cbt_sets_handout_id_fkey;
alter table public.cbt_sets add constraint cbt_sets_handout_id_fkey foreign key (handout_id) references public.handouts(id) on delete set null;
alter table public.essay_questions drop constraint if exists essay_questions_handout_id_fkey;
alter table public.essay_questions add constraint essay_questions_handout_id_fkey foreign key (handout_id) references public.handouts(id) on delete set null;

-- 2. Until 013 runs, the older app still lets students post to the shared library, but only plain student posts:
-- they can't label a post as a class rep's, put it in a class, attach a stored file, or hide it.
drop policy if exists "library items: students post plain items only" on public.library_items;
create policy "library items: students post plain items only" on public.library_items as restrictive for insert to authenticated
  with check (coalesce(uploader_role, 'student') = 'student' and status = 'active' and file_id is null and school_id is null
              and department_id is null and level is null and session is null and hidden_by is null and hidden_at is null);

-- 3. Schools with their own full department list (ATBU so far). Every other school shows the common list plus
-- its own approved extras, so approving one request no longer hides the common list.
alter table public.schools add column if not exists own_departments boolean not null default false;
update public.schools set own_departments = true where slug = 'abubakar-tafawa-balewa-university-bauchi';

-- 4. A student can always read the school and department their profile points to, even while it waits for a
-- check (a classmate may have asked for it first).
drop policy if exists "schools read" on public.schools;
create policy "schools read" on public.schools for select
  using (status = 'active' or requested_by = auth.uid() or public.is_admin()
         or id = (select p.school_id from public.profiles p where p.id = auth.uid()));
drop policy if exists "departments read" on public.departments;
create policy "departments read" on public.departments for select
  using (status = 'active' or requested_by = auth.uid() or public.is_admin()
         or id = (select p.department_id from public.profiles p where p.id = auth.uid()));

-- The request functions now return the school / department itself, so the app can use it straight away even
-- when someone else asked for it first.
drop function if exists public.request_school(text, text, text, text, text);
create function public.request_school(p_name text, p_short text default null, p_kind text default null,
  p_state text default null, p_city text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_n int; v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if length(v_name) < 4 or length(v_name) > 120 then raise exception 'bad_name'; end if;
  select id into v_id from schools where lower(name) = lower(v_name) and status <> 'rejected' limit 1;
  if v_id is null then
    select count(*) into v_n from schools where requested_by = auth.uid() and status = 'pending';
    if v_n >= 3 then raise exception 'too_many_requests'; end if;
    insert into schools (slug, name, short, kind, state, city, status, requested_by)
    values ('request-' || replace(gen_random_uuid()::text, '-', ''), v_name,
            coalesce(nullif(left(btrim(coalesce(p_short, '')), 24), ''), left(v_name, 24)),
            case when p_kind in ('university', 'polytechnic', 'college', 'nursing') then p_kind else 'other' end,
            nullif(left(btrim(coalesce(p_state, '')), 40), ''), nullif(left(btrim(coalesce(p_city, '')), 60), ''), 'pending', auth.uid())
    returning id into v_id;
  end if;
  return (select jsonb_build_object('id', id, 'name', name, 'short', short, 'aliases', aliases, 'kind', kind, 'state', state, 'city', city, 'status', status)
            from schools where id = v_id);
end $$;
revoke execute on function public.request_school(text, text, text, text, text) from public, anon;
grant execute on function public.request_school(text, text, text, text, text) to authenticated;

drop function if exists public.request_department(uuid, text);
create function public.request_department(p_school uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_n int; v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if length(v_name) < 3 or length(v_name) > 80 then raise exception 'bad_name'; end if;
  if not exists (select 1 from schools where id = p_school and status <> 'rejected') then raise exception 'no_school'; end if;
  select id into v_id from departments
   where (school_id = p_school or school_id is null) and lower(name) = lower(v_name) and status <> 'rejected'
   order by school_id nulls last limit 1;
  if v_id is null then
    select count(*) into v_n from departments where requested_by = auth.uid() and status = 'pending';
    if v_n >= 3 then raise exception 'too_many_requests'; end if;
    insert into departments (school_id, name, status, requested_by) values (p_school, v_name, 'pending', auth.uid()) returning id into v_id;
  end if;
  return (select jsonb_build_object('id', id, 'name', name, 'faculty', faculty, 'school_id', school_id, 'status', status) from departments where id = v_id);
end $$;
revoke execute on function public.request_department(uuid, text) from public, anon;
grant execute on function public.request_department(uuid, text) to authenticated;

-- 5. Students only see a file's type, size and page count; who uploaded it first and where it's stored stay
-- on the server.
revoke select on public.files from anon, authenticated;
grant select (id, mime, size, pages) on public.files to authenticated;

-- 6. Uploads that were started but never finished count towards the daily limit, and a daily job removes them.
create table if not exists public.pending_uploads (
  path text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.pending_uploads enable row level security;
revoke all on public.pending_uploads from anon, authenticated;

-- Proof files: at most 12 per student (the daily job also removes proofs no application uses).
drop policy if exists "proofs upload own" on storage.objects;
create policy "proofs upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text
              and (select count(*) from storage.objects o where o.bucket_id = 'proofs' and (storage.foldername(o.name))[1] = auth.uid()::text) < 12);

-- 7. Merging a requested school into the right one moves everything that belongs to it: students (and their
-- department where it matches), courses (or, for a code the right school already has, everything that used
-- it), class reps, applications and School library items.
create or replace function public.admin_merge_school(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d record; c record; t uuid; v_short text;
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if p_from = p_to then return; end if;
  select short into v_short from schools where id = p_to;
  for d in select * from departments where school_id = p_from loop
    select id into t from departments where school_id = p_to and lower(name) = lower(d.name) and status <> 'rejected' limit 1;
    if t is null then
      select id into t from departments where school_id is null and lower(name) = lower(d.name) and status = 'active' limit 1;
    end if;
    if t is null then
      update departments set school_id = p_to where id = d.id;
    else
      update profiles set department_id = t, department = (select name from departments where id = t) where department_id = d.id;
      update class_roles set department_id = t where department_id = d.id;
      update rep_applications set department_id = t where department_id = d.id;
      update library_items set department_id = t where department_id = d.id;
      update departments set status = 'rejected' where id = d.id;
    end if;
  end loop;
  update profiles set school_id = p_to, school = v_short where school_id = p_from;
  for c in select * from courses where school_id = p_from loop
    select id into t from courses where school_id = p_to
       and upper(regexp_replace(code, '\s+', '', 'g')) = upper(regexp_replace(c.code, '\s+', '', 'g')) limit 1;
    if t is null then
      update courses set school_id = p_to where id = c.id;
    else
      insert into profile_courses (profile_id, course_id, exam_date) select profile_id, t, exam_date from profile_courses where course_id = c.id on conflict do nothing;
      delete from profile_courses where course_id = c.id;
      insert into tutor_courses (tutor_id, course_id) select tutor_id, t from tutor_courses where course_id = c.id on conflict do nothing;
      delete from tutor_courses where course_id = c.id;
      update handouts set course_id = t where course_id = c.id;
      update library_items set course_id = t where course_id = c.id;
    end if;
  end loop;
  update class_roles set school_id = p_to where school_id = p_from;
  update rep_applications set school_id = p_to where school_id = p_from;
  update library_items li set school_id = p_to
   where li.school_id = p_from
     and not (li.file_id is not null and exists (select 1 from library_items x where x.school_id = p_to and x.file_id = li.file_id and x.status <> 'removed'));
  update schools set status = 'rejected', merged_into = p_to where id = p_from;
end $$;
revoke execute on function public.admin_merge_school(uuid, uuid) from public, anon;
grant execute on function public.admin_merge_school(uuid, uuid) to authenticated;

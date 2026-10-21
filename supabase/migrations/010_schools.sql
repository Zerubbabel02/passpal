-- PassPal 010: one list of Nigerian schools, departments per school, admins, and courses that belong to a school.
-- Safe for the app that is live now: it only adds tables, columns and functions, and fills them in for existing
-- students and courses. Run it once, then supabase/seed/schools.sql (the full list of schools).

-- ---------- Admins ----------
-- Only the owner for now. Nobody can read or change this table from the app; is_admin() answers "am I one?".
create table if not exists public.admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
create or replace function public.is_admin(u uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = u);
$$;
revoke execute on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;
insert into public.admins (user_id) select id from public.profiles where id = 'c51bcb78-08a6-4ef8-b955-a919e40eb1bf' on conflict do nothing;

-- ---------- Schools ----------
-- Universities, polytechnics and colleges, with the full name, the short name students use (ATBU, UNILAG, GSU)
-- and other names to search by. short_checked: someone has confirmed the short name (otherwise it was made up
-- from the full name). A student who can't find their school asks for it: it's added as 'pending', they can use
-- it straight away, and an admin approves it (or merges it into the right school).
create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  short text not null,
  aliases text[] not null default '{}',
  kind text not null default 'university' check (kind in ('university', 'polytechnic', 'college', 'nursing', 'other')),
  ownership text check (ownership in ('federal', 'state', 'private', 'military')),
  state text,
  city text,
  short_checked boolean not null default false,
  status text not null default 'active' check (status in ('active', 'pending', 'rejected')),
  requested_by uuid references public.profiles(id) on delete set null,
  merged_into uuid references public.schools(id),
  created_at timestamptz not null default now()
);
alter table public.schools enable row level security;
drop policy if exists "schools read" on public.schools;
create policy "schools read" on public.schools for select
  using (status = 'active' or requested_by = auth.uid() or public.is_admin());
revoke insert, update, delete on public.schools from anon, authenticated;
create index if not exists schools_status on public.schools (status);

-- "Can't find your school?" At most 3 waiting requests per student; asking for the same name again reuses it.
create or replace function public.request_school(p_name text, p_short text default null, p_kind text default null,
  p_state text default null, p_city text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_n int; v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if length(v_name) < 4 or length(v_name) > 120 then raise exception 'bad_name'; end if;
  select id into v_id from schools where lower(name) = lower(v_name) and status <> 'rejected' limit 1;
  if v_id is not null then return v_id; end if;
  select count(*) into v_n from schools where requested_by = auth.uid() and status = 'pending';
  if v_n >= 3 then raise exception 'too_many_requests'; end if;
  insert into schools (slug, name, short, kind, state, city, status, requested_by)
  values ('request-' || replace(gen_random_uuid()::text, '-', ''), v_name,
          coalesce(nullif(left(btrim(coalesce(p_short, '')), 24), ''), left(v_name, 24)),
          case when p_kind in ('university', 'polytechnic', 'college', 'nursing') then p_kind else 'other' end,
          nullif(left(btrim(coalesce(p_state, '')), 40), ''), nullif(left(btrim(coalesce(p_city, '')), 60), ''), 'pending', auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.request_school(text, text, text, text, text) from public, anon;
grant execute on function public.request_school(text, text, text, text, text) to authenticated;

-- ---------- Departments ----------
-- A school with its own list (ATBU first) shows only that list. Every other school shows the common list
-- (school_id null). "Add your department" works like a school request: usable at once, approved by an admin.
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete cascade,
  faculty text,
  name text not null,
  status text not null default 'active' check (status in ('active', 'pending', 'rejected')),
  requested_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists departments_school_name
  on public.departments (coalesce(school_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
alter table public.departments enable row level security;
drop policy if exists "departments read" on public.departments;
create policy "departments read" on public.departments for select
  using (status = 'active' or requested_by = auth.uid() or public.is_admin());
revoke insert, update, delete on public.departments from anon, authenticated;

create or replace function public.request_department(p_school uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_n int; v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if length(v_name) < 3 or length(v_name) > 80 then raise exception 'bad_name'; end if;
  if not exists (select 1 from schools where id = p_school and (status = 'active' or requested_by = auth.uid())) then raise exception 'no_school'; end if;
  select id into v_id from departments
   where (school_id = p_school or school_id is null) and lower(name) = lower(v_name) and status <> 'rejected'
   order by school_id nulls last limit 1;
  if v_id is not null then return v_id; end if;
  select count(*) into v_n from departments where requested_by = auth.uid() and status = 'pending';
  if v_n >= 3 then raise exception 'too_many_requests'; end if;
  insert into departments (school_id, name, status, requested_by) values (p_school, v_name, 'pending', auth.uid()) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.request_department(uuid, text) from public, anon;
grant execute on function public.request_department(uuid, text) to authenticated;

-- ---------- Profiles: which school and department ----------
-- profiles.school and profiles.department (text) stay, filled with the short name and the department's name,
-- so everything that shows them keeps working.
alter table public.profiles add column if not exists school_id uuid references public.schools(id) on delete set null;
alter table public.profiles add column if not exists department_id uuid references public.departments(id) on delete set null;
grant update (school_id, department_id) on public.profiles to authenticated;

-- ---------- Courses belong to a school ----------
-- "CS 324" at ATBU is not "CS 324" at UNILAG. The same code can now exist once per school. A course added by a
-- student goes to their school (filled in here, so older versions of the app keep working too).
alter table public.courses add column if not exists school_id uuid references public.schools(id);
alter table public.courses drop constraint if exists courses_code_key;
create unique index if not exists courses_school_code on public.courses (school_id, upper(regexp_replace(code, '\s+', '', 'g')));
create index if not exists courses_school on public.courses (school_id);
create or replace function public._course_school() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.school_id is null and new.created_by is not null then
    select school_id into new.school_id from profiles where id = new.created_by;
  end if;
  return new;
end $$;
drop trigger if exists courses_school on public.courses;
create trigger courses_school before insert on public.courses for each row execute function public._course_school();
drop policy if exists "signed-in users can add courses" on public.courses;
create policy "signed-in users can add courses" on public.courses for insert to authenticated
  with check (created_by = auth.uid() and (school_id is null or school_id = (select p.school_id from public.profiles p where p.id = auth.uid())));

-- The courses of the signed-in student's school, for the course lists in the app.
create or replace function public.school_courses() returns setof public.courses
language sql stable security invoker set search_path = public as $$
  select c.* from courses c where c.school_id = (select p.school_id from profiles p where p.id = auth.uid()) order by c.code;
$$;
revoke execute on function public.school_courses() from public, anon;
grant execute on function public.school_courses() to authenticated;

-- ---------- Leaderboard: "My class" means the same school, department and level ----------
create or replace function public.leaderboard(p_scope text, p_course uuid default null)
returns table (user_id uuid, name text, username text, avatar_url text, xp int, rank int, is_me boolean)
language sql stable security definer set search_path = public as $$
  with me as (
    select id, school_id, lower(trim(department)) as dep, lower(trim(coalesce(level, ''))) as lvl from profiles where id = auth.uid()
  ),
  week_start as (
    select date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' as t
  ),
  pool as (
    select p.id from profiles p, me
    where (p.show_on_leaderboard or p.id = me.id) and (
      p_scope = 'all'
      or (p_scope = 'class' and me.dep is not null and me.dep <> ''
          and lower(trim(p.department)) = me.dep and lower(trim(coalesce(p.level, ''))) = me.lvl
          and (me.school_id is null or p.school_id = me.school_id))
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

-- ---------- Starting data ----------
-- The two schools students already use (the full list comes from supabase/seed/schools.sql).
insert into public.schools (slug, name, short, aliases, kind, ownership, state, city, short_checked) values
  ('abubakar-tafawa-balewa-university-bauchi', 'Abubakar Tafawa Balewa University, Bauchi', 'ATBU',
   array['Abubakar Tafawa Balewa University', 'ATBU Bauchi', 'Tafawa Balewa'], 'university', 'federal', 'Bauchi', 'Bauchi', true),
  ('gombe-state-university-gombe', 'Gombe State University, Gombe', 'GSU', array['Gombe State University', 'Gombe State Uni'], 'university', 'state', 'Gombe', 'Gombe', true)
on conflict (slug) do nothing;

-- ATBU's departments, by faculty (from atbu.edu.ng and Wikipedia, October 2026).
insert into public.departments (school_id, faculty, name)
select s.id, d.faculty, d.name
from public.schools s, (values
  ('Agriculture', 'Agricultural Economics and Extension'), ('Agriculture', 'Animal Production'), ('Agriculture', 'Crop Production'), ('Agriculture', 'Soil Science'),
  ('Computing', 'Computer Science'),
  ('Engineering', 'Agricultural and Bio-Resource Engineering'), ('Engineering', 'Automobile Engineering'), ('Engineering', 'Chemical Engineering'),
  ('Engineering', 'Civil Engineering'), ('Engineering', 'Computer and Communication Engineering'), ('Engineering', 'Electrical and Electronics Engineering'),
  ('Engineering', 'Mechanical/Production Engineering'), ('Engineering', 'Mechatronics and Systems Engineering'), ('Engineering', 'Petroleum Engineering'),
  ('Environmental Technology', 'Architecture'), ('Environmental Technology', 'Building'), ('Environmental Technology', 'Environmental Management Technology'),
  ('Environmental Technology', 'Estate Management and Valuation'), ('Environmental Technology', 'Industrial Design'), ('Environmental Technology', 'Quantity Surveying'),
  ('Environmental Technology', 'Surveying and Geo-Informatics'), ('Environmental Technology', 'Urban and Regional Planning'),
  ('Management Sciences', 'Accounting'), ('Management Sciences', 'Banking and Finance'), ('Management Sciences', 'Business Management'),
  ('Management Sciences', 'Management and Information Technology'), ('Management Sciences', 'Technopreneurship'),
  ('Medical Sciences', 'Chemical Pathology'), ('Medical Sciences', 'Haematology'), ('Medical Sciences', 'Histopathology'), ('Medical Sciences', 'Human Physiology'),
  ('Medical Sciences', 'Medical Biochemistry'), ('Medical Sciences', 'Medical Microbiology'), ('Medical Sciences', 'Nursing Science'),
  ('Medical Sciences', 'Obstetrics and Gynaecology'), ('Medical Sciences', 'Pharmacology'), ('Medical Sciences', 'Public Health'), ('Medical Sciences', 'Surgery'),
  ('Science', 'Biochemistry'), ('Science', 'Biological Sciences'), ('Science', 'Chemistry'), ('Science', 'Ecology'), ('Science', 'Geology'),
  ('Science', 'Mathematical Sciences'), ('Science', 'Microbiology'), ('Science', 'Physics'),
  ('Technology Education', 'Education Foundation'), ('Technology Education', 'Library and Information Science'),
  ('Technology Education', 'Science Education'), ('Technology Education', 'Vocational and Technology Education')
) as d(faculty, name)
where s.slug = 'abubakar-tafawa-balewa-university-bauchi'
on conflict do nothing;

-- The common list, for every school that doesn't have its own yet.
insert into public.departments (school_id, name)
select null, n from unnest(array[
  'Accounting', 'Adult Education', 'Agricultural Economics', 'Agricultural Engineering', 'Agricultural Extension', 'Agriculture', 'Anatomy', 'Animal Science',
  'Arabic', 'Architecture', 'Banking and Finance', 'Biochemistry', 'Biology', 'Botany', 'Building', 'Business Administration', 'Business Education',
  'Chemical Engineering', 'Chemistry', 'Civil Engineering', 'Computer Engineering', 'Computer Science', 'Criminology', 'Crop Science', 'Cyber Security',
  'Dentistry', 'Early Childhood Education', 'Economics', 'Education and Biology', 'Education and Chemistry', 'Education and English', 'Education and Mathematics',
  'Education and Physics', 'Educational Management', 'Electrical and Electronics Engineering', 'English', 'Entrepreneurship', 'Environmental Management',
  'Estate Management', 'Fine and Applied Arts', 'Fisheries', 'Food Science and Technology', 'Forestry', 'French', 'Geography', 'Geology', 'Guidance and Counselling',
  'Hausa', 'History', 'Hospitality and Tourism', 'Human Kinetics', 'Igbo', 'Industrial Chemistry', 'Information Technology', 'Insurance', 'International Relations',
  'Islamic Studies', 'Law', 'Library and Information Science', 'Linguistics', 'Marketing', 'Mass Communication', 'Mathematics', 'Mechanical Engineering',
  'Mechatronics Engineering', 'Medical Laboratory Science', 'Medicine and Surgery', 'Microbiology', 'Music', 'Nursing', 'Nutrition and Dietetics',
  'Office Technology and Management', 'Petroleum Engineering', 'Pharmacy', 'Philosophy', 'Physics', 'Physiology', 'Physiotherapy', 'Political Science',
  'Primary Education', 'Psychology', 'Public Administration', 'Public Health', 'Quantity Surveying', 'Radiography', 'Religious Studies',
  'Science Laboratory Technology', 'Social Studies', 'Sociology', 'Software Engineering', 'Soil Science', 'Statistics', 'Surveying and Geoinformatics',
  'Theatre Arts', 'Urban and Regional Planning', 'Veterinary Medicine', 'Yoruba', 'Zoology'
]) as n
on conflict do nothing;

-- Students who typed their school before this list existed. "ATBU Bauchi" is ATBU; "GSU" is Gombe State University.
-- Anyone else is asked to pick their school once in the app.
update public.profiles set school_id = (select id from public.schools where slug = 'abubakar-tafawa-balewa-university-bauchi')
 where school_id is null and (school ~* '\matbu\M' or school ~* 'tafawa');
update public.profiles set school_id = (select id from public.schools where slug = 'gombe-state-university-gombe')
 where school_id is null and upper(btrim(school)) in ('GSU', 'GOMBE STATE UNIVERSITY');
update public.profiles p set school = s.short from public.schools s where p.school_id = s.id and p.school is distinct from s.short;
-- Their department, where it matches their school's list (or the common list for schools without one).
update public.profiles p set department_id = d.id, department = d.name
  from public.departments d
 where p.department_id is null and p.school_id is not null and lower(d.name) = lower(btrim(p.department)) and d.status = 'active'
   and (d.school_id = p.school_id
        or (d.school_id is null and not exists (select 1 from public.departments x where x.school_id = p.school_id and x.status = 'active')));

-- Courses: to the school of the student who added them; the original sample courses are ATBU's.
update public.courses c set school_id = coalesce((select p.school_id from public.profiles p where p.id = c.created_by),
                                                 (select id from public.schools where slug = 'abubakar-tafawa-balewa-university-bauchi'))
 where c.school_id is null;

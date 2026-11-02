-- PassPal 020: course lists by class (Stage 1). A course stays one record per school; course_classes says which
-- classes (department + level at that school) take it. Lists are collected from students' own picks.

alter table public.profile_courses add column if not exists kind text not null default 'class'
  check (kind in ('class', 'carryover'));

create table if not exists public.course_classes (
  course_id uuid not null references public.courses(id) on delete cascade,
  dept_key text not null, -- lower(trim(department)), the same class match the leaderboard uses
  level text not null,
  added_by uuid references public.profiles(id) on delete set null,
  official_by uuid references public.profiles(id) on delete set null,
  official_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (course_id, dept_key, level)
);
create index if not exists course_classes_class on public.course_classes (dept_key, level);
alter table public.course_classes enable row level security;
drop policy if exists "signed-in users read class lists" on public.course_classes;
create policy "signed-in users read class lists" on public.course_classes for select to authenticated using (true);

-- Decides whether a pick is a class course or a carryover, and links the course to the right class.
-- The first digit of a code hints at its level. It is only a hint: a course already on the class's list stays a
-- class course. A carryover links to the level its code suggests, so it never lands on the student's own list.
create or replace function public.classify_course_pick(p_profile uuid, p_course uuid, p_kind text) returns text
language plpgsql security definer set search_path = public as $$
declare v_dep text; v_lvl text; v_hint text;
begin
  select lower(trim(department)), level into v_dep, v_lvl from profiles where id = p_profile;
  if coalesce(v_dep, '') = '' or coalesce(v_lvl, '') = '' then return p_kind; end if;
  select substring(code from '(\d)\d{2,3}[A-Za-z]?\s*$') || '00' into v_hint from courses where id = p_course;
  if p_kind = 'class' and exists (select 1 from course_classes where course_id = p_course and dept_key = v_dep and level = v_lvl) then
    return 'class';
  end if;
  if p_kind = 'carryover' or (v_lvl ~ '^\d+$' and v_hint is not null and v_hint <> v_lvl) then
    if v_hint is not null and v_hint <> v_lvl then
      insert into course_classes (course_id, dept_key, level, added_by) values (p_course, v_dep, v_hint, p_profile) on conflict do nothing;
    end if;
    return 'carryover';
  end if;
  insert into course_classes (course_id, dept_key, level, added_by) values (p_course, v_dep, v_lvl, p_profile) on conflict do nothing;
  return 'class';
end $$;
revoke execute on function public.classify_course_pick(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.profile_courses_classify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.kind := public.classify_course_pick(new.profile_id, new.course_id, new.kind);
  return new;
end $$;
drop trigger if exists profile_courses_classify on public.profile_courses;
create trigger profile_courses_classify before insert on public.profile_courses
  for each row execute function public.profile_courses_classify();

-- The 132 picks students already made become the first class lists.
update public.profile_courses pc set kind = public.classify_course_pick(pc.profile_id, pc.course_id, 'class');

-- Every course linked to the caller's department, at any level, with how many classmates picked it.
create or replace function public.class_courses()
returns table (id uuid, code text, name text, level text, picks int, official boolean, can_verify boolean)
language sql stable security definer set search_path = public as $$
  with me as (select school_id, lower(trim(department)) as dep from profiles where id = auth.uid())
  select c.id, c.code, c.name, cc.level,
    (select count(*)::int from profile_courses pc join profiles p on p.id = pc.profile_id
      where pc.course_id = c.id and pc.kind = 'class' and p.school_id = m.school_id
        and lower(trim(p.department)) = m.dep and p.level = cc.level),
    cc.official_at is not null,
    exists (select 1 from class_roles r join departments d on d.id = r.department_id
      where r.user_id = auth.uid() and r.status = 'active' and r.ends_at > now() and r.school_id = m.school_id
        and r.level = cc.level and lower(trim(d.name)) = m.dep)
  from me m
  join course_classes cc on cc.dept_key = m.dep
  join courses c on c.id = cc.course_id and c.school_id = m.school_id
  order by 5 desc, c.code;
$$;
revoke execute on function public.class_courses() from public, anon;
grant execute on function public.class_courses() to authenticated;

-- A class rep marks a course on their own class's list as Official (or takes that back).
create or replace function public.rep_set_official(p_course uuid, p_level text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid; v_dep text;
begin
  select school_id, lower(trim(department)) into v_school, v_dep from profiles where id = auth.uid();
  if not exists (select 1 from class_roles r join departments d on d.id = r.department_id
      where r.user_id = auth.uid() and r.status = 'active' and r.ends_at > now() and r.school_id = v_school
        and r.level = p_level and lower(trim(d.name)) = v_dep) then
    raise exception 'not_class_rep';
  end if;
  update course_classes set official_at = case when p_on then now() end, official_by = case when p_on then auth.uid() end
   where course_id = p_course and dept_key = v_dep and level = p_level;
end $$;
revoke execute on function public.rep_set_official(uuid, text, boolean) from public, anon;
grant execute on function public.rep_set_official(uuid, text, boolean) to authenticated;

-- One student can add up to 25 new courses a day (a course form can hold about 15).
alter table public.courses add column if not exists created_at timestamptz;
alter table public.courses alter column created_at set default now();
create or replace function public.courses_daily_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and (select count(*) from courses c where c.created_by = auth.uid()
      and c.created_at >= date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') >= 25 then
    raise exception 'course_limit';
  end if;
  return new;
end $$;
drop trigger if exists courses_daily_limit on public.courses;
create trigger courses_daily_limit before insert on public.courses
  for each row execute function public.courses_daily_limit();

-- Students who skipped the questions were quietly labelled "ATBU Bauchi". They now have no school until they pick one.
alter table public.profiles alter column school drop default;
update public.profiles set school = null where school_id is null;

-- Tutors: how they teach, and where they are. Existing tutors start on In person.
alter table public.tutors add column if not exists teach_mode text not null default 'in_person'
  check (teach_mode in ('in_person', 'online', 'both'));

create or replace function public.tutor_places()
returns table (id uuid, school_id uuid, school_short text, state text)
language sql stable security definer set search_path = public as $$
  select t.id, s.id, s.short, s.state from tutors t join profiles p on p.id = t.id left join schools s on s.id = p.school_id;
$$;
revoke execute on function public.tutor_places() from public, anon;
grant execute on function public.tutor_places() to authenticated;

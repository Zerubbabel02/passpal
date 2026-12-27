-- PassPal 035: launch fixes (28 Dec 2026). Run 034 first. Safe to re-run. Deletes nothing and changes no existing row.
-- 1. "Needs you": a list of things waiting for the admin.
-- 2. Students ask for files in the School library, and the class rep sees how many want each one.
-- 3. A session that ended gets a follow-up question, so none stays "Agreed" for ever.
-- 4. A tutor or a student can't have two sessions at the same time.
-- 5. A quiz remembers which parts of a long handout it covered.

-- ---------- 1. Needs you ----------
-- `key` names the thing (like "dispute:123"), so the same thing is never listed twice.
create table if not exists public.admin_alerts (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (char_length(key) <= 160),
  kind text not null check (kind in ('dispute', 'refund_failed', 'payment', 'bounced', 'refund', 'session')),
  title text not null,
  body text not null default '',
  payment_id uuid references public.payments(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete cascade,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references auth.users(id) on delete set null
);
create index if not exists admin_alerts_open on public.admin_alerts (created_at) where closed_at is null;
create index if not exists admin_alerts_payment on public.admin_alerts (payment_id);
create index if not exists admin_alerts_booking on public.admin_alerts (booking_id);
alter table public.admin_alerts enable row level security;          -- no student can read or write it
revoke all on public.admin_alerts from public, anon, authenticated;
grant select, insert, update on public.admin_alerts to service_role;

-- What really arrived, kept on the payment, so "₦1,200 came in for a ₦2,000 pass" can be shown.
alter table public.payments add column if not exists got_amount bigint, add column if not exists got_currency text;

-- ---------- 2. Asking for files ----------
create table if not exists public.library_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  level text not null check (level ~ '^\d{3}$'),
  course_id uuid not null references public.courses(id) on delete cascade,
  kind text not null check (kind in ('handout', 'past_question', 'notes')),
  created_at timestamptz not null default now(),
  done_at timestamptz                                               -- when a matching file was added
);
-- One open request per student, course and kind.
create unique index if not exists library_requests_once on public.library_requests (user_id, course_id, kind) where done_at is null;
create index if not exists library_requests_class on public.library_requests (school_id, department_id, level) where done_at is null;
create index if not exists library_requests_course on public.library_requests (course_id);
alter table public.library_requests enable row level security;      -- only PassPal's server reads and writes it
revoke all on public.library_requests from public, anon, authenticated;
grant select, insert, update, delete on public.library_requests to service_role;

-- ---------- 3. Did your session happen? ----------
alter table public.bookings
  add column if not exists ask_from timestamptz,                    -- don't ask before this (they moved it)
  add column if not exists asked_at timestamptz,                    -- when PassPal asked both people
  add column if not exists student_answer text,
  add column if not exists tutor_answer text;
alter table public.bookings drop constraint if exists bookings_answers_check;
alter table public.bookings add constraint bookings_answers_check
  check (coalesce(student_answer, 'yes') in ('yes', 'moved', 'problem') and coalesce(tutor_answer, 'yes') in ('yes', 'moved', 'problem'));

-- ---------- 5. Parts of a long handout ----------
alter table public.cbt_sets add column if not exists parts int[];

-- ---------- 4. No double booking ----------
-- The database itself refuses, so two people accepting at the same second can't both get the hour. It only looks when
-- a session is being agreed (or its time changes), so old rows are never touched.
create or replace function public.no_session_clash() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid; other public.bookings;
begin
  if new.status is distinct from 'accepted' or new.starts_at is null then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'accepted' and old.starts_at is not distinct from new.starts_at and old.minutes is not distinct from new.minutes then return new; end if;
  -- Take turns per person, always in the same order, so two bookings can't wait for each other.
  a := least(new.tutor_id, new.student_id); b := greatest(new.tutor_id, new.student_id);
  perform pg_advisory_xact_lock(hashtextextended('session:' || a::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('session:' || b::text, 0));
  select * into other from public.bookings x
    where x.id <> new.id and x.status = 'accepted' and x.starts_at is not null
      and (x.tutor_id in (new.tutor_id, new.student_id) or x.student_id in (new.tutor_id, new.student_id))
      and x.starts_at < new.starts_at + make_interval(mins => coalesce(new.minutes, 60))
      and new.starts_at < x.starts_at + make_interval(mins => coalesce(x.minutes, 60))
    limit 1;
  if found then
    raise exception 'SESSION_CLASH:%', case when new.tutor_id in (other.tutor_id, other.student_id) then 'tutor' else 'student' end;
  end if;
  return new;
end; $$;
revoke execute on function public.no_session_clash() from public, anon, authenticated;
drop trigger if exists bookings_no_clash on public.bookings;
create trigger bookings_no_clash before insert or update of status, starts_at, minutes on public.bookings
  for each row execute function public.no_session_clash();

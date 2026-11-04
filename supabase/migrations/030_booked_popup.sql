-- Simpler booking, 3 Nov 2026: a request carries the day, time, length and price, and the tutor can accept it as it is.
-- When a session is booked, each person sees a pop-up once; these record when they closed it. Safe to re-run.
alter table public.bookings add column if not exists student_seen_booked_at timestamptz;
alter table public.bookings add column if not exists tutor_seen_booked_at timestamptz;

-- Sessions booked before this change don't pop up.
update public.bookings set student_seen_booked_at = coalesce(student_seen_booked_at, now()), tutor_seen_booked_at = coalesce(tutor_seen_booked_at, now())
  where status <> 'requested';

-- PassPal 015: contact details for tutor sessions, a guard on session requests, and "back online" tracking.
-- Safe for the app that is live now (it only adds things; the booking guard allows everything the app does).

-- ---------- Contact details ----------
-- One place per student (Edit profile; tutors fill the same fields when they apply). Private: only the owner
-- sees them, plus the other person in a session request the tutor has accepted. Numbers are stored in
-- international form (+234...); usernames without the @. The app turns them into WhatsApp / call / Telegram /
-- Instagram links.
create table if not exists public.profile_contacts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  whatsapp text check (whatsapp ~ '^\+[0-9]{8,15}$'),
  phone text check (phone ~ '^\+[0-9]{8,15}$'),
  telegram text check (telegram ~ '^[A-Za-z0-9_]{3,32}$'),
  instagram text check (instagram ~ '^[A-Za-z0-9_.]{1,30}$'),
  other_url text check (other_url ~ '^https://\S{4,}$' and char_length(other_url) <= 300), -- Postgres caps {n,m} at 255
  updated_at timestamptz not null default now()
);
alter table public.profile_contacts enable row level security;
drop policy if exists "contacts own" on public.profile_contacts;
create policy "contacts own" on public.profile_contacts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "contacts after an accepted session" on public.profile_contacts;
create policy "contacts after an accepted session" on public.profile_contacts for select using (
  exists (select 1 from public.bookings b where b.status in ('accepted', 'completed')
           and ((b.student_id = auth.uid() and b.tutor_id = profile_contacts.user_id)
             or (b.tutor_id = auth.uid() and b.student_id = profile_contacts.user_id))));
grant select, insert, update, delete on public.profile_contacts to authenticated;

-- ---------- Session requests: who may change what ----------
-- Before this, either person could set any status, so a student could "accept" their own request (which now
-- unlocks contact details). The tutor accepts or declines; the student can cancel a request; either can mark
-- an accepted session done; the tutor can also cancel an accepted one. Nothing else about a request changes.
create or replace function public._booking_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return new; end if; -- the server itself
  if new.student_id is distinct from old.student_id or new.tutor_id is distinct from old.tutor_id
     or new.course_id is distinct from old.course_id or new.amount is distinct from old.amount
     or new.message is distinct from old.message or new.created_at is distinct from old.created_at then
    raise exception 'booking_fields_locked';
  end if;
  if new.status = old.status then return new; end if;
  if me = old.tutor_id and old.status = 'requested' and new.status in ('accepted', 'declined') then return new; end if;
  if me = old.student_id and old.status = 'requested' and new.status = 'cancelled' then return new; end if;
  if me in (old.student_id, old.tutor_id) and old.status = 'accepted' and new.status = 'completed' then return new; end if;
  if me = old.tutor_id and old.status = 'accepted' and new.status = 'cancelled' then return new; end if;
  raise exception 'booking_status_not_allowed';
end $$;
drop trigger if exists bookings_guard on public.bookings;
create trigger bookings_guard before update on public.bookings for each row execute function public._booking_guard();
-- New requests always start as "requested".
drop policy if exists "student can create booking" on public.bookings;
create policy "student can create booking" on public.bookings for insert
  with check (auth.uid() = student_id and coalesce(status, 'requested') = 'requested' and student_id <> tutor_id);

-- ---------- "Your buddy is online" only after a real break ----------
-- When a student opens PassPal, the server compares now with when they were last active: buddies hear about
-- it only if they had been away for at least an hour. Written by the server only.
alter table public.profiles add column if not exists last_active_at timestamptz;

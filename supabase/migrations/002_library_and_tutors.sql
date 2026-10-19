-- PassPal 002: shared library and tutor marketplace (already applied to the live database).

-- Shared past-questions / handouts library
create table public.library_items (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid references public.profiles(id) on delete set null,
  course_id uuid references public.courses(id),
  title text not null,
  item_type text default 'past_question',
  year text,
  content text,
  created_at timestamptz default now()
);
alter table public.library_items enable row level security;
create policy "library items are public read" on public.library_items for select using (true);
create policy "authenticated users can upload library items" on public.library_items for insert to authenticated with check (auth.uid() = uploaded_by);
create policy "owner can delete their library item" on public.library_items for delete using (auth.uid() = uploaded_by);

-- Tutor marketplace
create table public.tutors (
  id uuid primary key references public.profiles(id) on delete cascade,
  bio text,
  hourly_rate int,
  subjects text,
  verification_status text default 'pending',
  created_at timestamptz default now()
);
alter table public.tutors enable row level security;
create policy "tutors are public read" on public.tutors for select using (true);
create policy "user manages own tutor profile" on public.tutors for all using (auth.uid() = id) with check (auth.uid() = id);

create table public.tutor_courses (
  tutor_id uuid references public.tutors(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  primary key (tutor_id, course_id)
);
alter table public.tutor_courses enable row level security;
create policy "tutor_courses public read" on public.tutor_courses for select using (true);
create policy "tutor manages own course list" on public.tutor_courses for all using (auth.uid() = tutor_id) with check (auth.uid() = tutor_id);

-- Bookings (status trail: requested, accepted, declined, completed, cancelled)
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.profiles(id) on delete cascade,
  tutor_id uuid references public.tutors(id) on delete cascade,
  course_id uuid references public.courses(id),
  message text,
  amount int,
  status text default 'requested',
  created_at timestamptz default now()
);
alter table public.bookings enable row level security;
create policy "student or tutor can see their bookings" on public.bookings for select using (auth.uid() = student_id or auth.uid() = tutor_id);
create policy "student can create booking" on public.bookings for insert with check (auth.uid() = student_id);
create policy "student or tutor can update their booking" on public.bookings for update using (auth.uid() = student_id or auth.uid() = tutor_id);

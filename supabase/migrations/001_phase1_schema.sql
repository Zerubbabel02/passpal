-- PassPal 001: core schema (already applied to the live database).
-- Reconstructed from the handoff; the PDF cut off long lines, so policies were rewritten in full.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  school text,
  department text,
  level text,
  daily_goal_minutes int default 20,
  streak_count int default 0,
  streak_best int default 0,
  last_practiced_date date,
  created_at timestamptz default now()
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  department text,
  level text
);

-- sample seed courses (replace with your own)
insert into public.courses (code, name, department, level) values
  ('CS 324', 'Theoretical Computer Science', 'Computer Science', '400'),
  ('CS 325', 'Organization of Programming', 'Computer Science', '400'),
  ('CS 326', 'Research Methodology', 'Computer Science', '400'),
  ('CS 523', 'Introduction to Computer Architecture', 'Computer Science', '500');

create table public.profile_courses (
  profile_id uuid references public.profiles(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  primary key (profile_id, course_id)
);

create table public.handouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  course_id uuid references public.courses(id),
  title text not null,
  extracted_text text,
  status text default 'ready',
  created_at timestamptz default now()
);

create table public.cbt_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  handout_id uuid references public.handouts(id),
  course_id uuid references public.courses(id),
  question_type text default 'objective',
  difficulty text default 'mixed',
  num_questions int default 10,
  created_at timestamptz default now()
);

create table public.cbt_questions (
  id uuid primary key default gen_random_uuid(),
  cbt_set_id uuid references public.cbt_sets(id) on delete cascade,
  order_index int,
  question_text text not null,
  options jsonb,
  correct_answer text,
  explanation text,
  topic_tag text
);

create table public.cbt_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  cbt_set_id uuid references public.cbt_sets(id),
  score int,
  total int,
  started_at timestamptz default now(),
  completed_at timestamptz
);

create table public.cbt_attempt_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid references public.cbt_attempts(id) on delete cascade,
  cbt_question_id uuid references public.cbt_questions(id),
  selected_answer text,
  is_correct boolean
);

create table public.essay_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  handout_id uuid references public.handouts(id),
  course_id uuid references public.courses(id),
  question_text text not null,
  max_marks int default 10,
  marking_guide text,
  created_at timestamptz default now()
);

create table public.essay_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  essay_question_id uuid references public.essay_questions(id) on delete cascade,
  answer_text text,
  marks_awarded int,
  feedback text,
  breakdown jsonb,
  created_at timestamptz default now()
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  role text not null,
  content text not null,
  course_id uuid references public.courses(id),
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;
alter table public.profile_courses enable row level security;
alter table public.handouts enable row level security;
alter table public.cbt_sets enable row level security;
alter table public.cbt_questions enable row level security;
alter table public.cbt_attempts enable row level security;
alter table public.cbt_attempt_answers enable row level security;
alter table public.essay_questions enable row level security;
alter table public.essay_submissions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.courses enable row level security;

create policy "own profile" on public.profiles for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "own profile_courses" on public.profile_courses for all using (auth.uid() = profile_id) with check (auth.uid() = profile_id);
create policy "own handouts" on public.handouts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own cbt_sets" on public.cbt_sets for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own cbt_questions" on public.cbt_questions for all
  using (exists (select 1 from public.cbt_sets s where s.id = cbt_set_id and s.user_id = auth.uid()))
  with check (exists (select 1 from public.cbt_sets s where s.id = cbt_set_id and s.user_id = auth.uid()));
create policy "own cbt_attempts" on public.cbt_attempts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own cbt_attempt_answers" on public.cbt_attempt_answers for all
  using (exists (select 1 from public.cbt_attempts a where a.id = attempt_id and a.user_id = auth.uid()))
  with check (exists (select 1 from public.cbt_attempts a where a.id = attempt_id and a.user_id = auth.uid()));
create policy "own essay_questions" on public.essay_questions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own essay_submissions" on public.essay_submissions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own chat_messages" on public.chat_messages for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "courses are public read" on public.courses for select using (true);

create function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email);
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

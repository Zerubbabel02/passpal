-- PassPal 022: handout sets (Stage 3). Files stay separate; a set lists them in order, so quizzes, sharing, offline
-- saving and duplicate detection keep working per file. Deleting a set keeps its files unless the app deletes them too.

create table if not exists public.handout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null,
  course_id uuid references public.courses(id) on delete set null,
  item_type text not null default 'handout',
  created_at timestamptz not null default now()
);
alter table public.handouts add column if not exists set_id uuid references public.handout_sets(id) on delete set null;
alter table public.handouts add column if not exists part_no int;
create index if not exists handouts_set on public.handouts (set_id, part_no);

alter table public.handout_sets enable row level security;
create policy "own handout sets" on public.handout_sets for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- A buddy sees a set's name once at least one of its parts is shared with them. Each part is still shared on its own.
create policy "handout sets shared with me" on public.handout_sets for select to authenticated using (
  exists (select 1 from public.handouts h join public.handout_shares s on s.handout_id = h.id where h.set_id = handout_sets.id and s.to_user = auth.uid())
);

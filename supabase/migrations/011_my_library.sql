-- PassPal 011: My library keeps the original PDF or photo, stores each file once, and lets students share
-- items privately with their buddies. Safe for the app that is live now (it only adds things).

-- ---------- Files ----------
-- Originals live in the private "library" storage bucket, named by their SHA-256 fingerprint, so 20 students
-- uploading the same handout store it once. Nobody reads the bucket directly: the server checks access and
-- hands out a link that works for an hour. 15 MB per file; photos are shrunk on the phone first.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library', 'library', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  sha256 text unique not null check (sha256 ~ '^[0-9a-f]{64}$'),
  path text unique not null,
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size int not null check (size > 0 and size <= 15728640),
  pages int,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
-- Who has uploaded (or been given) a file. Only the server adds rows: after checking the upload really is that
-- file, or when a student saves something shared with them.
create table if not exists public.file_owners (
  file_id uuid not null references public.files(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (file_id, user_id)
);
alter table public.files enable row level security;
alter table public.file_owners enable row level security;
revoke insert, update, delete on public.files, public.file_owners from anon, authenticated;
drop policy if exists "file owners read own" on public.file_owners;
create policy "file owners read own" on public.file_owners for select using (user_id = auth.uid());

-- ---------- My library: handouts get their original file and a kind ----------
alter table public.handouts add column if not exists file_id uuid references public.files(id) on delete set null;
alter table public.handouts add column if not exists item_type text not null default 'handout' check (item_type in ('handout', 'past_question', 'notes'));
alter table public.handouts add column if not exists copied_from uuid references public.handouts(id) on delete set null;
create index if not exists handouts_user on public.handouts (user_id, created_at desc);
create index if not exists handouts_file on public.handouts (file_id);

-- ---------- Sharing with buddies ----------
-- Private: only the buddies it was sent to see it. If the owner deletes the item, the shares go with it;
-- a buddy who tapped "Save to my library" keeps their own copy.
create table if not exists public.handout_shares (
  id uuid primary key default gen_random_uuid(),
  handout_id uuid not null references public.handouts(id) on delete cascade,
  from_user uuid not null references public.profiles(id) on delete cascade,
  to_user uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (handout_id, to_user)
);
create index if not exists handout_shares_to on public.handout_shares (to_user, created_at desc);
alter table public.handout_shares enable row level security;
revoke insert, update on public.handout_shares from anon, authenticated;
drop policy if exists "shares read" on public.handout_shares;
create policy "shares read" on public.handout_shares for select using (auth.uid() in (from_user, to_user));
-- The sender can stop sharing; the receiver can remove it from their list.
drop policy if exists "shares remove" on public.handout_shares;
create policy "shares remove" on public.handout_shares for delete using (auth.uid() in (from_user, to_user));
grant select, delete on public.handout_shares to authenticated;

-- Can the signed-in student open this file? Their own upload, or a handout shared with them.
-- (Migration 012 adds the school library.)
create or replace function public.can_read_file(f uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from file_owners where file_id = f and user_id = auth.uid())
      or exists (select 1 from handout_shares s join handouts h on h.id = s.handout_id where h.file_id = f and s.to_user = auth.uid());
$$;
revoke execute on function public.can_read_file(uuid) from public, anon;
grant execute on function public.can_read_file(uuid) to authenticated;
drop policy if exists "files read" on public.files;
create policy "files read" on public.files for select using (public.can_read_file(id));

-- Handouts: your own, plus ones shared with you (read only). A handout can only point at a file you own.
drop policy if exists "handouts shared with me" on public.handouts;
create policy "handouts shared with me" on public.handouts for select
  using (exists (select 1 from public.handout_shares s where s.handout_id = handouts.id and s.to_user = auth.uid()));
drop policy if exists "handout file is yours" on public.handouts;
create policy "handout file is yours" on public.handouts as restrictive for insert to authenticated
  with check (file_id is null or exists (select 1 from public.file_owners o where o.file_id = handouts.file_id and o.user_id = auth.uid()));
drop policy if exists "handout file is yours (update)" on public.handouts;
create policy "handout file is yours (update)" on public.handouts as restrictive for update to authenticated
  with check (file_id is null or exists (select 1 from public.file_owners o where o.file_id = handouts.file_id and o.user_id = auth.uid()));

-- "Save to my library" on something a buddy shared: your own copy (same stored file, no extra space).
create or replace function public.save_shared_handout(p_handout uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare h handouts; v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into h from handouts where id = p_handout;
  if h.id is null or not exists (select 1 from handout_shares where handout_id = p_handout and to_user = auth.uid()) then raise exception 'not_shared'; end if;
  select id into v_id from handouts where user_id = auth.uid() and copied_from = p_handout limit 1;
  if v_id is not null then return v_id; end if;
  if h.file_id is not null then insert into file_owners (file_id, user_id) values (h.file_id, auth.uid()) on conflict do nothing; end if;
  insert into handouts (user_id, course_id, title, extracted_text, status, file_id, item_type, copied_from)
  values (auth.uid(), h.course_id, h.title, h.extracted_text, h.status, h.file_id, h.item_type, h.id)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.save_shared_handout(uuid) from public, anon;
grant execute on function public.save_shared_handout(uuid) to authenticated;

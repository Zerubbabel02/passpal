-- PassPal 016: Kiki chats you can go back to, files attached in chat, challenges up to 100 questions, and
-- challenge results only for the two players. Additive: the app that is live now keeps working with it.

-- ---------- Kiki chats ----------
-- Each conversation is a chat (the history panel lists them). Messages belong to one chat.
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  title text not null default 'New chat' check (char_length(title) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chats_user_recent on public.chats (user_id, updated_at desc);
alter table public.chats enable row level security;
drop policy if exists "chats own" on public.chats;
create policy "chats own" on public.chats for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.chats to authenticated;

alter table public.chat_messages add column if not exists chat_id uuid references public.chats(id) on delete cascade;
-- What was attached to a message: [{name, kind: "pdf"|"image", pages?, path?, text?}] (text = a typed PDF's words).
alter table public.chat_messages add column if not exists attachments jsonb;
-- A card under Kiki's reply when Kiki did something: {type: "quiz"|"challenge", id, n, title, buddy?}.
alter table public.chat_messages add column if not exists card jsonb;
create index if not exists chat_messages_chat on public.chat_messages (chat_id, created_at);

-- Earlier messages become chats: one per student and course, split where there was a gap of over 6 hours.
do $$
declare r record; cid uuid;
begin
  for r in
    with m as (
      select id, user_id, course_id, role, content, created_at,
             case when created_at - lag(created_at) over (partition by user_id, course_id order by created_at) > interval '6 hours'
                  then 1 else 0 end as brk
      from public.chat_messages where chat_id is null),
    s as (select *, sum(brk) over (partition by user_id, course_id order by created_at) as grp from m)
    select user_id, course_id, grp, min(created_at) as first_at, max(created_at) as last_at,
           (array_agg(content order by created_at) filter (where role = 'user'))[1] as first_q,
           array_agg(id) as ids
    from s group by user_id, course_id, grp
  loop
    insert into public.chats (user_id, course_id, title, created_at, updated_at)
    values (r.user_id, r.course_id, left(coalesce(nullif(regexp_replace(r.first_q, '\s+', ' ', 'g'), ''), 'Chat with Kiki'), 60), r.first_at, r.last_at)
    returning id into cid;
    update public.chat_messages set chat_id = cid where id = any (r.ids);
  end loop;
end $$;

-- ---------- Files attached in chat ----------
-- Photos and scanned PDFs go to the private "chat" bucket in the student's own folder. (Typed PDFs aren't
-- uploaded: the phone reads their text.) chat_files lets the daily clean-up delete them after 30 days.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat', 'chat', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "chat upload own" on storage.objects;
create policy "chat upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "chat read own" on storage.objects;
create policy "chat read own" on storage.objects for select to authenticated
  using (bucket_id = 'chat' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "chat delete own" on storage.objects;
create policy "chat delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and (storage.foldername(name))[1] = auth.uid()::text);

create table if not exists public.chat_files (
  path text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.chat_files enable row level security;
drop policy if exists "chat files own" on public.chat_files;
create policy "chat files own" on public.chat_files for all
  using (user_id = auth.uid()) with check (user_id = auth.uid() and split_part(path, '/', 1) = auth.uid()::text);
grant select, insert, delete on public.chat_files to authenticated;

-- ---------- Challenges: up to 100 questions ----------
alter table public.challenges drop constraint if exists challenges_n_check;
alter table public.challenges add constraint challenges_n_check check (n between 3 and 100);
create or replace function public.create_challenge(p_opponent uuid, p_qtype text, p_course uuid, p_title text, p_questions jsonb)
 returns uuid language plpgsql security definer set search_path = public as $function$
declare
  uid uuid := auth.uid();
  cid uuid;
  q jsonb;
  i int := 0;
  cnt int := jsonb_array_length(coalesce(p_questions, '[]'::jsonb));
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_opponent = uid or not are_friends(uid, p_opponent) then raise exception 'you can only challenge your study buddies'; end if;
  if cnt < 3 or cnt > 100 then raise exception 'a challenge needs 3 to 100 questions'; end if;
  if p_qtype not in ('objective', 'fill') then raise exception 'unknown question type'; end if;
  insert into challenges (challenger, opponent, qtype, course_id, title, n)
  values (uid, p_opponent, p_qtype, p_course, left(p_title, 80), cnt) returning id into cid;
  for q in select * from jsonb_array_elements(p_questions) loop
    insert into challenge_questions (challenge_id, idx, question_text, options, answer, accept, explanation)
    values (cid, i, left(q->>'question_text', 1000), case when jsonb_typeof(q->'options') = 'object' then q->'options' end,
            left(q->>'answer', 200), coalesce(q->'accept', '[]'::jsonb), left(q->>'explanation', 1000));
    i := i + 1;
  end loop;
  return cid;
end $function$;

-- ---------- "This week": challenge results only for the two players ----------
-- Before, "Favour played a challenge with Ada (2/5)" showed to all of Favour's buddies. Now a challenge
-- event names the other player (with_user) and only those two see it. Other activity (quizzes, streaks,
-- studying with Kiki) still shows to buddies, so they can cheer.
alter table public.buddy_events add column if not exists with_user uuid references public.profiles(id) on delete cascade;
update public.buddy_events e set with_user = case when c.challenger = e.user_id then c.opponent else c.challenger end
from public.challenges c
where e.kind = 'challenge' and e.with_user is null
  and ((c.challenger = e.user_id and c.challenger_done_at between e.created_at - interval '2 minutes' and e.created_at + interval '2 minutes')
    or (c.opponent = e.user_id and c.opponent_done_at between e.created_at - interval '2 minutes' and e.created_at + interval '2 minutes'));
drop policy if exists "events read own or friends" on public.buddy_events;
create policy "events read own or friends" on public.buddy_events for select using (
  user_id = auth.uid()
  or (kind = 'challenge' and with_user = auth.uid())
  or (kind is distinct from 'challenge' and public.are_friends(auth.uid(), user_id)));
-- Cheering follows the same rule: you can only cheer what you can see.
drop policy if exists "cheers give" on public.cheers;
create policy "cheers give" on public.cheers for insert with check (
  from_user = auth.uid() and exists (select 1 from public.buddy_events e where e.id = event_id and e.user_id <> auth.uid()
    and ((e.kind = 'challenge' and e.with_user = auth.uid()) or (e.kind is distinct from 'challenge' and public.are_friends(auth.uid(), e.user_id)))));

-- ---------- Added the same day ----------
-- A typed PDF's words, kept apart from "attachments" so the chat screen doesn't download them with every message.
alter table public.chat_messages add column if not exists files_text jsonb;
-- Quizzes Kiki makes in chat have a title (others are named after their handout or course).
alter table public.cbt_sets add column if not exists title text check (char_length(title) <= 80);

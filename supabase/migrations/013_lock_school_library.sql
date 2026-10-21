-- PassPal 013: run when the new app (with My library and the School library) goes live, not before:
-- the older app still lets students share past questions with everyone, and this switches that off.
-- From now on only class reps, their assistants and admins add to the School library (through the server,
-- which logs every addition in library_moderation).
drop policy if exists "authenticated users can upload library items" on public.library_items;
drop policy if exists "owner can delete their library item" on public.library_items;
drop policy if exists "library items: students post plain items only" on public.library_items;
revoke insert, update, delete on public.library_items from anon, authenticated;

-- Every post that didn't come through the server (no 'add' in the log) was made by a student in the older app,
-- whatever its labels say. Each uploader keeps theirs in My library (unless they already have that exact
-- item), and it leaves the School library. Nothing is deleted; it's marked 'removed' with the reason.
create temporary table student_posts on commit drop as
  select li.* from public.library_items li
   where li.status <> 'removed'
     and not exists (select 1 from public.library_moderation m where m.item_id = li.id and m.action = 'add');

insert into public.file_owners (file_id, user_id)
select distinct sp.file_id, sp.uploaded_by from student_posts sp where sp.file_id is not null and sp.uploaded_by is not null
on conflict do nothing;

insert into public.handouts (user_id, course_id, title, extracted_text, item_type, file_id)
select sp.uploaded_by, sp.course_id, sp.title, sp.content,
       case when sp.item_type in ('handout', 'past_question', 'notes') then sp.item_type else 'past_question' end, sp.file_id
  from student_posts sp
 where sp.uploaded_by is not null
   and not exists (select 1 from public.handouts h where h.user_id = sp.uploaded_by and h.title = sp.title
                   and h.extracted_text is not distinct from sp.content);

update public.library_items li
   set status = 'removed', uploader_role = coalesce(li.uploader_role, 'student'), hidden_at = now(),
       hidden_reason = 'Moved to the uploader''s My library: students no longer add to the School library.'
  from student_posts sp
 where li.id = sp.id;

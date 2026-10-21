-- PassPal 013: run when the new app (with My library and the School library) goes live, not before:
-- the older app still lets students share past questions with everyone, and this switches that off.
-- From now on only class reps, their assistants and admins add to the School library (through the server).
drop policy if exists "authenticated users can upload library items" on public.library_items;
drop policy if exists "owner can delete their library item" on public.library_items;
revoke insert, update, delete on public.library_items from anon, authenticated;

-- Items students shared before this change: each uploader keeps theirs in My library, and it leaves the
-- School library (nothing is deleted; it's marked 'removed' with the reason).
insert into public.handouts (user_id, course_id, title, extracted_text, item_type, file_id)
select li.uploaded_by, li.course_id, li.title, li.content,
       case when li.item_type in ('handout', 'past_question', 'notes') then li.item_type else 'past_question' end, li.file_id
  from public.library_items li
 where li.uploader_role = 'student' and li.status <> 'removed' and li.uploaded_by is not null
   and not exists (select 1 from public.handouts h where h.user_id = li.uploaded_by and h.title = li.title);
update public.library_items
   set status = 'removed', hidden_at = now(), hidden_reason = 'Moved to the uploader''s My library: students no longer add to the School library.'
 where uploader_role = 'student' and status <> 'removed';

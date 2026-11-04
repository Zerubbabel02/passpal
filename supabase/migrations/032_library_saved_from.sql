-- PassPal 032: where a saved copy in My library came from (Library redesign, 4 Nov 2026). Safe to re-run.
-- My library now shows three sections: Saved from School library, Your uploads, and Shared by buddies. A copy
-- made by save_school_item is 'school'; one made by save_shared_handout is 'buddy', with who shared it, so a
-- saved buddy file stays under Shared by buddies after the share itself is gone. Uploads stay null.
-- Only adds: no row or column is deleted.

alter table public.handouts add column if not exists saved_from text check (saved_from in ('school', 'buddy'));
alter table public.handouts add column if not exists shared_by uuid references public.profiles(id) on delete set null;

create or replace function public.save_school_item(p_item uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare li library_items; v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into li from library_items where id = p_item;
  if li.id is null or not public.can_see_item(li) or li.status <> 'active' then raise exception 'not_found'; end if;
  -- Already in My library (saved before, or a rep's own upload of the same file): that copy is kept as it is.
  select id into v_id from handouts where user_id = auth.uid() and file_id is not distinct from li.file_id and title = li.title limit 1;
  if v_id is not null then return v_id; end if;
  if li.file_id is not null then insert into file_owners (file_id, user_id) values (li.file_id, auth.uid()) on conflict do nothing; end if;
  insert into handouts (user_id, course_id, title, extracted_text, file_id, item_type, saved_from)
  values (auth.uid(), li.course_id, li.title, li.content, li.file_id,
          case when li.item_type in ('handout', 'past_question', 'notes') then li.item_type else 'handout' end, 'school')
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.save_shared_handout(p_handout uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare h handouts; v_id uuid; v_from uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into h from handouts where id = p_handout;
  select from_user into v_from from handout_shares where handout_id = p_handout and to_user = auth.uid() limit 1;
  if h.id is null or v_from is null then raise exception 'not_shared'; end if;
  select id into v_id from handouts where user_id = auth.uid() and copied_from = p_handout limit 1;
  if v_id is not null then return v_id; end if;
  if h.file_id is not null then insert into file_owners (file_id, user_id) values (h.file_id, auth.uid()) on conflict do nothing; end if;
  insert into handouts (user_id, course_id, title, extracted_text, status, file_id, item_type, copied_from, saved_from, shared_by)
  values (auth.uid(), h.course_id, h.title, h.extracted_text, h.status, h.file_id, h.item_type, h.id, 'buddy', v_from)
  returning id into v_id;
  return v_id;
end $$;

-- Copies saved before today. Buddy copies are the ones with copied_from (only save_shared_handout sets it).
update public.handouts c set saved_from = 'buddy',
  shared_by = coalesce((select s.from_user from public.handout_shares s where s.handout_id = c.copied_from and s.to_user = c.user_id limit 1),
                       (select o.user_id from public.handouts o where o.id = c.copied_from))
where c.copied_from is not null and c.saved_from is null;

-- School copies: same file and title as a School library item someone else added before the copy was made.
-- A class rep's own upload that they also posted to the School library has the same uploader, so it stays an upload.
update public.handouts h set saved_from = 'school'
where h.saved_from is null and h.copied_from is null and h.file_id is not null
  and exists (select 1 from public.library_items li where li.file_id = h.file_id and li.title = h.title
              and li.uploaded_by is distinct from h.user_id and li.created_at <= h.created_at);

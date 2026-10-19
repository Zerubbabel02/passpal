-- PassPal 005: better sign-up for Google (and every other) sign-in.
-- Google sign-ups get their name and photo copied into the profile. Names/photos are only trusted when
-- they really came from Google: anyone could attach their own "metadata" to an email sign-up request, and
-- this trigger runs before the email is confirmed, so trusting it would let a stranger plant a name or
-- photo on someone else's future profile. Usernames stay within the app's 3-20 character rule, and a
-- username clash can never block a sign-up.
create or replace function public.handle_new_user() returns trigger as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  -- app metadata is set by Supabase itself; students cannot write it.
  from_google boolean := coalesce(new.raw_app_meta_data->>'provider', 'email') = 'google';
  v_name text;
  v_photo text;
  v_base text := lower(regexp_replace(coalesce(nullif(split_part(new.email, '@', 1), ''), 'user'), '[^a-zA-Z0-9_]', '', 'g'));
begin
  if from_google then
    v_name := left(nullif(trim(coalesce(meta->>'full_name', meta->>'name', '')), ''), 80);
    v_photo := nullif(coalesce(meta->>'avatar_url', meta->>'picture', ''), '');
    if v_photo !~ '^https://' then v_photo := null; end if;
  end if;
  if v_base = '' then v_base := 'user'; end if;
  begin
    -- 15 + "_" + 4 = 20 characters at most.
    insert into public.profiles (id, email, username, full_name, display_name, avatar_url)
    values (new.id, new.email, left(v_base, 15) || '_' || substr(new.id::text, 1, 4), v_name, split_part(v_name, ' ', 1), v_photo);
  exception when unique_violation then
    -- Username taken (very rare): 7 + "_" + 12 = 20 characters, using more of the user id.
    insert into public.profiles (id, email, username, full_name, display_name, avatar_url)
    values (new.id, new.email, left(v_base, 7) || '_' || replace(substr(new.id::text, 1, 13), '-', ''), v_name, split_part(v_name, ' ', 1), v_photo)
    on conflict (id) do nothing;
  end;
  return new;
end; $$ language plpgsql security definer set search_path = public;

-- Existing usernames longer than 20 characters (made by the old trigger) are shortened once, keeping them unique.
update public.profiles p
set username = left(regexp_replace(split_part(p.username, '_', 1), '[^a-z0-9]', '', 'g'), 11) || '_' || replace(substr(p.id::text, 1, 9), '-', '')
where length(p.username) > 20;

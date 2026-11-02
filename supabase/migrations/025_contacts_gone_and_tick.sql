-- PassPal 025: run after the chat code is live. Applied 2 Nov 2026 in two parts (025a, 025b).
-- Saved contact details are kept but closed to every student (the owner's decision, 2 Nov 2026). Nothing deletes them.

-- 025a. The 5-minute clock. The route checks this token, which never leaves the database and the server.
create table if not exists public.cron_token (token text primary key);
alter table public.cron_token enable row level security; -- no policies: server only
revoke all on public.cron_token from anon, authenticated;
insert into public.cron_token (token)
select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
where not exists (select 1 from public.cron_token);

create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('passpal-sessions-tick', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://passpal.ng/api/cron/sessions',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-tick', (select token from public.cron_token limit 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$job$);

-- 025b. Nobody can read or write saved contact details any more.
revoke all on public.profile_contacts from anon, authenticated;
-- Every change to a session now goes through /api/sessions.
revoke insert, update, delete, truncate on public.bookings from anon, authenticated;
-- Stopping tutoring sets left_at, so ratings and sessions stay.
revoke delete, truncate on public.tutors from anon, authenticated;

-- PassPal 009: phone notifications (web push): challenge invites, results, "your buddy is online", streak reminders.

-- One row per phone/browser that said yes to notifications. The endpoint is the address the browser's push
-- service gave us; it belongs to whoever is signed in on that device now. Only the server reads or writes it.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- What we last sent each student, so reminders go once a day and "buddy online" at most every few hours.
create table if not exists public.notify_sent (
  user_id uuid not null references public.profiles(id) on delete cascade,
  key text not null,              -- 'reminder', 'online:<buddy id>'
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.notify_sent enable row level security;
revoke all on public.notify_sent from anon, authenticated;

-- Each student's choices (Settings > Notifications). reminder_on already exists (the daily streak reminder).
alter table public.profiles add column if not exists notify_challenges boolean not null default true;
alter table public.profiles add column if not exists notify_buddies boolean not null default true;
alter table public.profiles add column if not exists share_online boolean not null default true;
grant update (notify_challenges, notify_buddies, share_online) on public.profiles to authenticated;

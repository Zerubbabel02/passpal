-- PassPal 033: Premium passes paid through Paystack (stage 1, Dec 2026). Safe to re-run.
-- A pass is a one-time payment that adds days of Premium (Exam pass 14, Monthly 30, Semester 120).
-- Only adds: two new tables and four new functions. No existing table, row or function changes.
-- Only the server writes here. A student can read their own rows and nobody else's; signed-out visitors get nothing.

-- Every checkout PassPal starts, saved before the student goes to Paystack. The server sets the amount and the
-- days, never the phone. user_id becomes null if the account is deleted, so the money record stays.
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  reference text not null unique,
  mode text not null check (mode in ('test', 'live')),   -- which Paystack key started it
  pass text not null check (pass in ('exam', 'month', 'semester')),
  days int not null check (days between 1 and 400),
  amount int not null check (amount > 0),                -- kobo (₦1 = 100)
  currency text not null default 'NGN',
  -- review = Paystack took money but the amount, currency or student doesn't match, so no Premium was given.
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'review')),
  review_note text,
  channel text,                                          -- card, bank_transfer, ussd, bank
  premium_from timestamptz,
  premium_until timestamptz,
  created_at timestamptz not null default now(),
  checked_at timestamptz,                                -- when the 5-minute job last asked Paystack about it
  paid_at timestamptz
);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
create index if not exists payments_open_idx on public.payments (mode, checked_at) where status in ('pending', 'failed');
alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;
grant select (id, user_id, reference, mode, pass, days, amount, currency, status, channel, premium_from, premium_until, created_at, paid_at)
  on public.payments to authenticated;
drop policy if exists payments_own on public.payments;
create policy payments_own on public.payments for select to authenticated using (user_id = (select auth.uid()));

-- When each student's Premium ends. A past date means Free again: nothing has to switch it off.
-- Test and live are separate rows, so a test payment never counts once the live key is in use.
create table if not exists public.premium (
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null check (mode in ('test', 'live')),
  until timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, mode)
);
create index if not exists premium_until_idx on public.premium (mode, until);
alter table public.premium enable row level security;
revoke all on public.premium from public, anon, authenticated;
grant select on public.premium to authenticated;
drop policy if exists premium_own on public.premium;
create policy premium_own on public.premium for select to authenticated using (user_id = (select auth.uid()));

-- Gives the pass for one payment, once. It locks the payment row, so the webhook and the return page (or the same
-- webhook five times) wait for each other and only the first adds the days. Days go on top of any days left.
-- result: 'granted' (this call added the days), 'already' (added before), 'review' (money doesn't match: nothing given).
create or replace function public.grant_pass(p_reference text, p_mode text, p_amount bigint, p_currency text, p_channel text,
  p_paid_at timestamptz, out result text, out new_until timestamptz)
language plpgsql security definer set search_path = public as $$
declare p public.payments; cur timestamptz; start_at timestamptz; why text;
begin
  select * into p from public.payments where reference = p_reference for update;
  if not found then raise exception 'unknown payment'; end if;
  if p.status = 'paid' then result := 'already'; new_until := p.premium_until; return; end if;
  if p.status = 'review' then result := 'review'; return; end if;

  why := case
    when p_mode is distinct from p.mode then 'Paystack mode ' || coalesce(p_mode, 'none') || ', expected ' || p.mode
    when upper(p_currency) is distinct from p.currency then 'Currency ' || coalesce(p_currency, 'none') || ', expected ' || p.currency
    when p_amount is distinct from p.amount::bigint then 'Amount ' || coalesce(p_amount::text, 'none') || ', expected ' || p.amount
    when p.user_id is null then 'The account was deleted before the payment arrived'
  end;
  if why is not null then
    update public.payments set status = 'review', review_note = left(why, 300), channel = left(p_channel, 40), paid_at = coalesce(p_paid_at, now())
      where id = p.id;
    result := 'review';
    return;
  end if;

  -- Two different payments by the same student at the same moment also take turns, so both add their days.
  perform pg_advisory_xact_lock(hashtext('premium:' || p.user_id::text));
  select pr.until into cur from public.premium pr where pr.user_id = p.user_id and pr.mode = p.mode;
  start_at := greatest(coalesce(cur, now()), now());
  new_until := start_at + make_interval(days => p.days);
  insert into public.premium (user_id, mode, until, updated_at) values (p.user_id, p.mode, new_until, now())
    on conflict (user_id, mode) do update set until = excluded.until, updated_at = now();
  update public.payments set status = 'paid', channel = left(p_channel, 40), paid_at = coalesce(p_paid_at, now()),
    premium_from = start_at, premium_until = new_until where id = p.id;
  result := 'granted';
end; $$;
revoke execute on function public.grant_pass(text, text, bigint, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.grant_pass(text, text, bigint, text, text, timestamptz) to service_role;

-- Free and Premium limits, counted in usage_daily (027) under kinds like 'plan:chat'. Days are Nigerian days; a week
-- starts on Monday, like the leaderboards.
-- Takes one use. Returns the day it was counted on (to give it back if the AI fails), or null when none are left.
create or replace function public.take_plan_use(p_user uuid, p_kind text, p_limit int, p_weekly boolean) returns date
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Africa/Lagos')::date; from_day date; used int;
begin
  perform pg_advisory_xact_lock(hashtext('plan:' || p_user::text || ':' || p_kind));
  from_day := case when p_weekly then date_trunc('week', today::timestamp)::date else today end;
  select coalesce(sum(n), 0) into used from public.usage_daily where user_id = p_user and kind = p_kind and day >= from_day;
  if used >= p_limit then return null; end if;
  insert into public.usage_daily as u (user_id, day, kind, n) values (p_user, today, p_kind, 1)
    on conflict (user_id, day, kind) do update set n = u.n + 1;
  return today;
end; $$;
revoke execute on function public.take_plan_use(uuid, text, int, boolean) from public, anon, authenticated;
grant execute on function public.take_plan_use(uuid, text, int, boolean) to service_role;

-- Gives one use back, when the AI call failed and the student got nothing.
create or replace function public.give_back_plan_use(p_user uuid, p_kind text, p_day date) returns void
language sql security definer set search_path = public as $$
  update public.usage_daily set n = n - 1 where user_id = p_user and kind = p_kind and day = p_day and n > 0;
$$;
revoke execute on function public.give_back_plan_use(uuid, text, date) from public, anon, authenticated;
grant execute on function public.give_back_plan_use(uuid, text, date) to service_role;

-- Remembers a one-time notice (notify_sent, 009). True only for the first caller, so two jobs running at the same
-- moment can't both send it.
create or replace function public.notice_once(p_user uuid, p_key text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notify_sent (user_id, key) values (p_user, p_key) on conflict do nothing;
  return found;
end; $$;
revoke execute on function public.notice_once(uuid, text) from public, anon, authenticated;
grant execute on function public.notice_once(uuid, text) to service_role;

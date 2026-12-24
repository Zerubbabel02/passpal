-- 033: Premium passes (Paystack, number 4 stage 1, 30 Nov 2026).
-- A pass is a one-time payment that adds days of Premium (Exam pass 14, Monthly 30, Semester 120). Only the server
-- writes these tables; students can read their own rows. Safe to re-run.

-- Every Paystack checkout PassPal starts. The server sets the amount and the days, never the phone.
-- user_id is kept as null if the account is deleted, so the money record stays.
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  reference text not null unique,
  purpose text not null default 'pass' check (purpose in ('pass')),
  pass text check (pass in ('exam', 'month', 'semester')),
  days int not null check (days between 1 and 400),
  amount int not null check (amount > 0),          -- kobo (₦1 = 100)
  currency text not null default 'NGN',
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  live boolean not null default false,             -- false = Paystack test mode, no real money
  channel text,                                    -- card, bank_transfer, ussd, bank
  premium_from timestamptz,
  premium_until timestamptz,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;
grant select on public.payments to authenticated;
drop policy if exists payments_own on public.payments;
create policy payments_own on public.payments for select to authenticated using (user_id = (select auth.uid()));

-- When each student's Premium ends. Past dates mean Free again: nothing has to switch it off.
create table if not exists public.premium (
  user_id uuid primary key references auth.users(id) on delete cascade,
  until timestamptz not null,
  updated_at timestamptz not null default now()
);
create index if not exists premium_until_idx on public.premium (until);
alter table public.premium enable row level security;
revoke all on public.premium from public, anon, authenticated;
grant select on public.premium to authenticated;
drop policy if exists premium_own on public.premium;
create policy premium_own on public.premium for select to authenticated using (user_id = (select auth.uid()));

-- Marks a checkout paid and adds its days, once. Paying again early adds the days on top of the current end date.
-- Both the webhook and the student's return page call it; whichever comes second gets fresh = false.
create or replace function public.grant_pass(p_reference text, p_amount int, p_currency text, p_channel text, p_paid_at timestamptz,
  out new_until timestamptz, out fresh boolean)
language plpgsql security definer set search_path = public as $$
declare p public.payments; cur timestamptz; start timestamptz;
begin
  select * into p from public.payments where reference = p_reference for update;
  if not found then raise exception 'unknown payment %', p_reference; end if;
  if p.status = 'paid' then new_until := p.premium_until; fresh := false; return; end if;
  if p_amount <> p.amount or upper(p_currency) <> p.currency then raise exception 'amount does not match for %', p_reference; end if;
  if p.user_id is null then raise exception 'payment % has no student', p_reference; end if;
  perform pg_advisory_xact_lock(hashtext('premium:' || p.user_id::text));
  select pr.until into cur from public.premium pr where pr.user_id = p.user_id;
  start := greatest(coalesce(cur, now()), now());
  new_until := start + make_interval(days => p.days);
  insert into public.premium (user_id, until, updated_at) values (p.user_id, new_until, now())
    on conflict (user_id) do update set until = excluded.until, updated_at = now();
  update public.payments set status = 'paid', channel = left(p_channel, 40), paid_at = coalesce(p_paid_at, now()),
    premium_from = start, premium_until = new_until where id = p.id;
  fresh := true;
end; $$;
revoke execute on function public.grant_pass(text, int, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.grant_pass(text, int, text, text, timestamptz) to service_role;

-- Free and Premium allowances (switched on at stage 5 with FREE_LIMITS_ON=1). Counted in usage_daily (027) under
-- kinds like 'plan:chat', over the last p_days Nigerian days (1 = today only, 7 = this past week).
create or replace function public.take_plan_quota(p_user uuid, p_kind text, p_limit int, p_days int) returns boolean
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Africa/Lagos')::date; used int;
begin
  perform pg_advisory_xact_lock(hashtext('quota:' || p_user::text || ':' || p_kind));
  select coalesce(sum(n), 0) into used from public.usage_daily
    where user_id = p_user and kind = p_kind and day > today - p_days;
  if used >= p_limit then return false; end if;
  insert into public.usage_daily as u (user_id, day, kind, n) values (p_user, today, p_kind, 1)
    on conflict (user_id, day, kind) do update set n = u.n + 1;
  return true;
end; $$;
revoke execute on function public.take_plan_quota(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.take_plan_quota(uuid, text, int, int) to service_role;

-- How much of an allowance is used, without taking any (Kiki checks web searches before deciding to search).
create or replace function public.plan_quota_used(p_user uuid, p_kind text, p_days int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(n), 0)::int from public.usage_daily
  where user_id = p_user and kind = p_kind and day > (now() at time zone 'Africa/Lagos')::date - p_days;
$$;
revoke execute on function public.plan_quota_used(uuid, text, int) from public, anon, authenticated;
grant execute on function public.plan_quota_used(uuid, text, int) to service_role;

-- PassPal 034: the Money page (payments, use since paying, refunds). Safe to re-run. Deletes no existing data.

-- 1. Room to remember a refund on each payment.
alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check
  check (status in ('pending', 'paid', 'failed', 'review', 'refunded'));
alter table public.payments
  add column if not exists refund_status text,     -- starting, then Paystack's own word: pending, processing, processed, failed, needs-attention
  add column if not exists refund_id bigint,       -- Paystack's number for the refund
  add column if not exists refund_at timestamptz,
  add column if not exists refund_by uuid references auth.users(id) on delete set null;

-- 2. The exact time of each use, next to the daily count.
alter table public.usage_daily add column if not exists times timestamptz[] not null default '{}';

create or replace function public.take_plan_use(p_user uuid, p_kind text, p_limit int, p_weekly boolean) returns date
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Africa/Lagos')::date; from_day date; used int;
begin
  perform pg_advisory_xact_lock(hashtext('plan:' || p_user::text || ':' || p_kind));
  from_day := case when p_weekly then date_trunc('week', today::timestamp)::date else today end;
  select coalesce(sum(n), 0) into used from public.usage_daily where user_id = p_user and kind = p_kind and day >= from_day;
  if used >= p_limit then return null; end if;
  insert into public.usage_daily as u (user_id, day, kind, n, times) values (p_user, today, p_kind, 1, array[now()])
    on conflict (user_id, day, kind) do update set n = u.n + 1, times = u.times || now();
  return today;
end; $$;

create or replace function public.give_back_plan_use(p_user uuid, p_kind text, p_day date) returns void
language sql security definer set search_path = public as $$
  update public.usage_daily set n = n - 1, times = times[1:greatest(cardinality(times) - 1, 0)]
    where user_id = p_user and kind = p_kind and day = p_day and n > 0;
$$;

-- 3. Same as before, plus one new line: a refunded payment can never switch Premium on again.
create or replace function public.grant_pass(p_reference text, p_mode text, p_amount bigint, p_currency text, p_channel text,
  p_paid_at timestamptz, out result text, out new_until timestamptz)
language plpgsql security definer set search_path = public as $$
declare p public.payments; cur timestamptz; start_at timestamptz; why text;
begin
  select * into p from public.payments where reference = p_reference for update;
  if not found then raise exception 'unknown payment'; end if;
  if p.status = 'refunded' then result := 'refunded'; return; end if;   -- the new line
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

-- 4. Today, this month and altogether (Nigerian time). Only money that was kept: refunded and review aren't in it.
create or replace function public.money_totals(p_mode text)
returns table (today bigint, month bigint, total bigint, to_review bigint, refunded bigint)
language sql stable security definer set search_path = public as $$
  select
    coalesce(sum(amount) filter (where status = 'paid' and (paid_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date), 0),
    coalesce(sum(amount) filter (where status = 'paid' and date_trunc('month', paid_at at time zone 'Africa/Lagos') = date_trunc('month', now() at time zone 'Africa/Lagos')), 0),
    coalesce(sum(amount) filter (where status = 'paid'), 0),
    count(*) filter (where status = 'review'),
    coalesce(sum(amount) filter (where status = 'refunded'), 0)
  from public.payments where mode = p_mode;
$$;

-- 5. What each student did between paying and now (or the refund). not_sure = used something that day, before times were kept.
create or replace function public.used_since_paying(p_ids uuid[])
returns table (payment_id uuid, messages bigint, quizzes bigint, essays bigint, challenges bigint, not_sure boolean)
language sql stable security definer set search_path = public as $$
  with p as (
    select id, user_id, paid_at, coalesce(refund_at, now()) as stop, (paid_at at time zone 'Africa/Lagos')::date as paid_day
    from public.payments where id = any(p_ids) and paid_at is not null and user_id is not null
  ), u as (
    select p.id, d.kind,
      (select count(*) from unnest(d.times) t where t > p.paid_at and t <= p.stop)
        + case when d.day > p.paid_day and d.day <= (p.stop at time zone 'Africa/Lagos')::date then greatest(d.n - cardinality(d.times), 0) else 0 end as c,
      d.day = p.paid_day and d.n > cardinality(d.times) as old
    from p join public.usage_daily d on d.user_id = p.user_id and d.day >= p.paid_day
      and d.kind in ('plan:chat', 'plan:quiz', 'plan:topic', 'plan:essay', 'plan:challenge')
  )
  select p.id,
    coalesce((select sum(c) from u where u.id = p.id and kind = 'plan:chat'), 0)::bigint,
    coalesce((select sum(c) from u where u.id = p.id and kind in ('plan:quiz', 'plan:topic')), 0)::bigint
      + (select count(*) from public.cbt_attempts a where a.user_id = p.user_id and a.started_at > p.paid_at and a.started_at <= p.stop),
    coalesce((select sum(c) from u where u.id = p.id and kind = 'plan:essay'), 0)::bigint
      + (select count(*) from public.essay_submissions s where s.user_id = p.user_id and s.created_at > p.paid_at and s.created_at <= p.stop),
    (select count(*) from public.challenges c where
         (c.challenger = p.user_id and (c.created_at > p.paid_at and c.created_at <= p.stop or c.challenger_started_at > p.paid_at and c.challenger_started_at <= p.stop))
      or (c.opponent = p.user_id and c.opponent_started_at > p.paid_at and c.opponent_started_at <= p.stop)),
    exists (select 1 from u where u.id = p.id and old)
  from p;
$$;

-- 6. Starting a refund: only one can ever start, even with two taps or two admins.
create or replace function public.refund_start(p_id uuid, p_admin uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.payments set refund_status = 'starting', refund_at = now(), refund_by = p_admin
    where id = p_id and status in ('paid', 'review') and refund_status is null;
  return found;
end; $$;

-- 7. Paystack accepted it: mark the payment refunded and take back only the days left on that pass. Other passes stay.
create or replace function public.refund_done(p_id uuid, p_refund_id bigint, p_status text) returns text
language plpgsql security definer set search_path = public as $$
declare p public.payments; gone interval; ends timestamptz;
begin
  select * into p from public.payments where id = p_id for update;
  if not found then raise exception 'unknown payment'; end if;
  if p.status = 'refunded' then
    update public.payments set refund_id = coalesce(p_refund_id, refund_id), refund_status = p_status where id = p_id;
    return 'already';
  end if;
  if p.status not in ('paid', 'review') then raise exception 'nothing to refund'; end if;

  if p.status = 'paid' and p.user_id is not null then
    perform pg_advisory_xact_lock(hashtext('premium:' || p.user_id::text));
    gone := greatest(p.premium_until - greatest(p.premium_from, now()), interval '0');
    update public.premium set until = until - gone, updated_at = now() where user_id = p.user_id and mode = p.mode returning until into ends;
    -- Nothing left: remove the end date, so the 48 free hours don't start either.
    if ends <= now() then delete from public.premium where user_id = p.user_id and mode = p.mode; end if;
    update public.payments set premium_from = premium_from - gone, premium_until = premium_until - gone
      where user_id = p.user_id and mode = p.mode and status = 'paid' and id <> p.id and premium_from >= p.premium_until;
  end if;
  update public.payments set status = 'refunded', refund_status = p_status, refund_id = p_refund_id, refund_at = coalesce(refund_at, now()) where id = p_id;
  return 'done';
end; $$;

-- 8. Only PassPal's server may use the new functions. Students and visitors can't.
revoke execute on function public.money_totals(text), public.used_since_paying(uuid[]), public.refund_start(uuid, uuid), public.refund_done(uuid, bigint, text)
  from public, anon, authenticated;
grant execute on function public.money_totals(text), public.used_since_paying(uuid[]), public.refund_start(uuid, uuid), public.refund_done(uuid, bigint, text)
  to service_role;

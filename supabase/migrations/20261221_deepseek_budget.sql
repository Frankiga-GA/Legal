-- Lifetime budget for requests made by LUSTI. Amounts are in micro-USD.
create table if not exists public.ai_spend_budgets (
  provider text primary key,
  limit_microusd bigint not null check (limit_microusd >= 0),
  committed_microusd bigint not null default 0 check (committed_microusd >= 0)
);
create table if not exists public.ai_spend_reservations (
  id uuid primary key,
  provider text not null references public.ai_spend_budgets(provider),
  reserved_microusd bigint not null check (reserved_microusd > 0),
  settled_microusd bigint,
  created_at timestamptz not null default now()
);
alter table public.ai_spend_budgets enable row level security;
alter table public.ai_spend_reservations enable row level security;
revoke all on public.ai_spend_budgets, public.ai_spend_reservations from anon, authenticated;
grant select, insert, update on public.ai_spend_budgets, public.ai_spend_reservations to service_role;

insert into public.ai_spend_budgets(provider, limit_microusd)
values ('deepseek', 20000000) on conflict (provider) do nothing;

create or replace function public.reserve_deepseek_budget(p_id uuid, p_amount bigint)
returns boolean language plpgsql set search_path = public as $$
begin
  if p_amount <= 0 then return false; end if;
  update ai_spend_budgets set committed_microusd = committed_microusd + p_amount
  where provider = 'deepseek' and committed_microusd + p_amount <= limit_microusd;
  if not found then return false; end if;
  insert into ai_spend_reservations(id, provider, reserved_microusd)
  values (p_id, 'deepseek', p_amount);
  return true;
end $$;

create or replace function public.settle_deepseek_budget(p_id uuid, p_actual bigint)
returns boolean language plpgsql set search_path = public as $$
declare r ai_spend_reservations%rowtype;
begin
  if p_actual < 0 then return false; end if;
  select * into r from ai_spend_reservations where id = p_id and provider = 'deepseek' for update;
  if not found or r.settled_microusd is not null then return false; end if;
  update ai_spend_budgets set committed_microusd = committed_microusd - r.reserved_microusd + p_actual
  where provider = 'deepseek';
  update ai_spend_reservations set settled_microusd = p_actual where id = p_id;
  return true;
end $$;

revoke all on function public.reserve_deepseek_budget(uuid, bigint) from public, anon, authenticated;
revoke all on function public.settle_deepseek_budget(uuid, bigint) from public, anon, authenticated;
grant execute on function public.reserve_deepseek_budget(uuid, bigint) to service_role;
grant execute on function public.settle_deepseek_budget(uuid, bigint) to service_role;

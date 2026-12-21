-- Run after 20261221_deepseek_budget.sql. Budgets are cumulative and can be increased.
create table if not exists public.ai_model_prices (
  provider text not null references public.ai_spend_budgets(provider),
  model text not null,
  input_usd_per_m numeric(18, 8) not null check (input_usd_per_m >= 0),
  output_usd_per_m numeric(18, 8) not null check (output_usd_per_m >= 0),
  margin_bps integer not null default 12500 check (margin_bps >= 10000),
  enabled boolean not null default true,
  primary key (provider, model)
);
alter table public.ai_model_prices enable row level security;
revoke all on public.ai_model_prices from public, anon, authenticated;
grant select, insert, update on public.ai_model_prices to service_role;

alter table public.ai_spend_reservations add column if not exists model text;
alter table public.ai_spend_reservations add column if not exists input_rate numeric(18, 8);
alter table public.ai_spend_reservations add column if not exists output_rate numeric(18, 8);
alter table public.ai_spend_reservations add column if not exists margin_bps integer;

-- Peak cache-miss prices per million tokens. Review when the provider changes prices.
insert into public.ai_model_prices(provider, model, input_usd_per_m, output_usd_per_m, margin_bps)
values ('deepseek', 'deepseek-flash', 0.30, 1.20, 12500),
       ('deepseek', 'deepseek-v4-pro', 1.32, 3.96, 12500)
on conflict (provider, model) do nothing;

create or replace function public.reserve_ai_budget(
  p_id uuid, p_provider text, p_model text, p_input bigint, p_output bigint
) returns boolean language plpgsql set search_path = public as $$
declare rate ai_model_prices%rowtype; amount bigint;
begin
  if p_input < 0 or p_output < 0 then return false; end if;
  select * into rate from ai_model_prices
  where provider = p_provider and model = p_model and enabled;
  if not found then return false; end if;
  amount := greatest(1, ceil((p_input * rate.input_usd_per_m + p_output * rate.output_usd_per_m) * rate.margin_bps / 10000)::bigint);
  update ai_spend_budgets set committed_microusd = committed_microusd + amount
  where provider = p_provider and committed_microusd + amount <= limit_microusd;
  if not found then return false; end if;
  insert into ai_spend_reservations(id, provider, reserved_microusd, model, input_rate, output_rate, margin_bps)
  values (p_id, p_provider, amount, p_model, rate.input_usd_per_m, rate.output_usd_per_m, rate.margin_bps);
  return true;
end $$;

create or replace function public.settle_ai_budget(p_id uuid, p_input bigint, p_output bigint)
returns boolean language plpgsql set search_path = public as $$
declare r ai_spend_reservations%rowtype; amount bigint;
begin
  if p_input < 0 or p_output < 0 then return false; end if;
  select * into r from ai_spend_reservations where id = p_id for update;
  if not found or r.settled_microusd is not null or r.input_rate is null then return false; end if;
  amount := ceil((p_input * r.input_rate + p_output * r.output_rate) * r.margin_bps / 10000)::bigint;
  update ai_spend_budgets set committed_microusd = committed_microusd - r.reserved_microusd + amount
  where provider = r.provider;
  update ai_spend_reservations set settled_microusd = amount where id = p_id;
  return true;
end $$;

revoke all on function public.reserve_ai_budget(uuid, text, text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.settle_ai_budget(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.reserve_ai_budget(uuid, text, text, bigint, bigint) to service_role;
grant execute on function public.settle_ai_budget(uuid, bigint, bigint) to service_role;

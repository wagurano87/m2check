create extension if not exists pgcrypto;

create table if not exists public.liquidity_meta (
  ticker text primary key,
  name text not null,
  short_name text not null,
  description text not null,
  frequency text not null,
  unit text not null default 'Billion Dollars',
  fred_url text not null,
  display_order integer not null unique,
  color text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.liquidity_values (
  id uuid primary key default gen_random_uuid(),
  ticker text not null references public.liquidity_meta(ticker) on update cascade on delete restrict,
  recorded_at date not null,
  value numeric(18, 4) not null,
  is_forward_filled boolean not null default false,
  source_recorded_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint liquidity_values_ticker_recorded_at_key unique (ticker, recorded_at),
  constraint liquidity_values_source_when_filled_chk check (
    (is_forward_filled = false and source_recorded_at is null)
    or
    (is_forward_filled = true and source_recorded_at is not null)
  )
);

create index if not exists liquidity_values_ticker_recorded_at_idx
  on public.liquidity_values (ticker, recorded_at desc);

create index if not exists liquidity_values_recorded_at_ticker_idx
  on public.liquidity_values (recorded_at desc, ticker);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_liquidity_meta_updated_at on public.liquidity_meta;
create trigger set_liquidity_meta_updated_at
before update on public.liquidity_meta
for each row execute function public.set_updated_at();

drop trigger if exists set_liquidity_values_updated_at on public.liquidity_values;
create trigger set_liquidity_values_updated_at
before update on public.liquidity_values
for each row execute function public.set_updated_at();

insert into public.liquidity_meta
  (ticker, name, short_name, description, frequency, unit, fred_url, display_order, color)
values
  (
    'WM2NS',
    'M2 Money Stock',
    'M2',
    '미국 M2 통화량. 계절조정 전 주간 데이터.',
    'Weekly',
    'Billion Dollars',
    'https://fred.stlouisfed.org/series/WM2NS',
    1,
    'cyan'
  ),
  (
    'WTREGEN',
    'Treasury General Account',
    'TGA',
    '미 재무부 일반계좌 잔고. 연준 대차대조표 부채 항목.',
    'Weekly',
    'Billion Dollars',
    'https://fred.stlouisfed.org/series/WTREGEN',
    2,
    'amber'
  ),
  (
    'RRPONTSYD',
    'Overnight Reverse Repurchase Agreements',
    'ON RRP',
    '상대방 역레포 잔액. 뉴욕 연은 일간 집계.',
    'Daily',
    'Billion Dollars',
    'https://fred.stlouisfed.org/series/RRPONTSYD',
    3,
    'violet'
  ),
  (
    'TOTRESNS',
    'Total Reserves of Depository Institutions',
    'Reserves',
    '상업은행 지급준비금. 계절조정 전 데이터.',
    'Biweekly/Monthly',
    'Billion Dollars',
    'https://fred.stlouisfed.org/series/TOTRESNS',
    4,
    'emerald'
  ),
  (
    'DTWEXBGS',
    'Nominal Broad U.S. Dollar Index',
    'Dollar Index',
    '연준 명목 광의 달러 인덱스. 주요 교역 상대국 통화 대비 달러 강도.',
    'Daily',
    'Index Jan 2006=100',
    'https://fred.stlouisfed.org/series/DTWEXBGS',
    5,
    'red'
  )
on conflict (ticker) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  description = excluded.description,
  frequency = excluded.frequency,
  unit = excluded.unit,
  fred_url = excluded.fred_url,
  display_order = excluded.display_order,
  color = excluded.color;

create or replace view public.liquidity_daily_pivot as
select
  recorded_at,
  max(value) filter (where ticker = 'WM2NS') as m2,
  max(value) filter (where ticker = 'WTREGEN') as tga,
  max(value) filter (where ticker = 'RRPONTSYD') as on_rrp,
  max(value) filter (where ticker = 'TOTRESNS') as reserves,
  (
    coalesce(max(value) filter (where ticker = 'TOTRESNS'), 0)
    + coalesce(max(value) filter (where ticker = 'RRPONTSYD'), 0)
    - coalesce(max(value) filter (where ticker = 'WTREGEN'), 0)
  ) as fed_net_liquidity
from public.liquidity_values
group by recorded_at;

alter table public.liquidity_meta enable row level security;
alter table public.liquidity_values enable row level security;

drop policy if exists "Public read liquidity meta" on public.liquidity_meta;
create policy "Public read liquidity meta"
on public.liquidity_meta
for select
to anon, authenticated
using (true);

drop policy if exists "Public read liquidity values" on public.liquidity_values;
create policy "Public read liquidity values"
on public.liquidity_values
for select
to anon, authenticated
using (true);

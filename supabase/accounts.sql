-- Accounts + server-side price alerts. Run once in Supabase -> SQL Editor (after schema.sql).
-- Login is Google OAuth handled by our own server routes; Supabase is only the database here.

create table if not exists app_users (
  id uuid primary key default gen_random_uuid(),
  google_sub text unique not null,
  email text not null,
  telegram_chat_id bigint,
  tg_link_hash text,            -- sha256 of the one-time Telegram link token (never the token itself)
  tg_link_exp timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  sym text not null,            -- display id, e.g. 'US10Y' or 'AAPL'
  y text not null,              -- Yahoo symbol the cron job prices it with
  cond text not null check (cond in ('above', 'below')),
  val numeric not null,
  created_at timestamptz not null default now(),
  triggered_at timestamptz,     -- alerts fire once; null = still watching
  triggered_price numeric,
  triggered_asof timestamptz,   -- exchange time of the quote that triggered it
  notified boolean,             -- kept for older code; `delivery` is the real state
  delivery text check (delivery in ('none', 'pending', 'sent', 'failed', 'blocked', 'unknown')), -- null = not fired yet
  attempts smallint not null default 0,  -- Telegram sends started
  next_attempt_at timestamptz   -- when a pending send is due; pushed ahead while one is in progress
);
create index if not exists alerts_user_idx on alerts (user_id);
create index if not exists alerts_active_idx on alerts (id) where triggered_at is null;
create index if not exists alerts_pending_idx on alerts (next_attempt_at) where delivery = 'pending';

-- Same rule as schema.sql: RLS on, no policies. Only our server (service-role key) can touch these.
alter table app_users enable row level security;
alter table alerts enable row level security;

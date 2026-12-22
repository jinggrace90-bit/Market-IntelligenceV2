-- Track Telegram delivery of alerts. Run once in Supabase -> SQL Editor BEFORE deploying the matching code.
-- Only adds columns; existing columns and rows stay. Safe to run twice.
begin;

alter table alerts add column if not exists delivery text
  check (delivery in ('none', 'pending', 'sent', 'failed', 'blocked', 'unknown'));
alter table alerts add column if not exists attempts smallint not null default 0;
alter table alerts add column if not exists next_attempt_at timestamptz;

create index if not exists alerts_pending_idx on alerts (next_attempt_at) where delivery = 'pending';

-- Alerts that already fired are only labelled, never re-sent (only 'pending' is ever sent).
update alerts
set delivery = case when notified then 'sent' when notified = false then 'failed' else 'unknown' end
where triggered_at is not null and delivery is null;

commit;

notify pgrst, 'reload schema';

-- Check:  select delivery, count(*) from alerts group by delivery;   (null = still watching)

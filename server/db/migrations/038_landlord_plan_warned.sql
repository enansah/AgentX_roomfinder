-- landlords with an unpaid plan are warned by SMS (once when it is paused, then every 3 days) that their rooms
-- may be removed from the map; this remembers when the last warning went out
alter table users add column if not exists plan_warned_at timestamptz;

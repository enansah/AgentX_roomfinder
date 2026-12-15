-- what the second manager may see: the main manager (the earliest active manager) switches areas off for them.
-- Empty means everything is on. Keys: team, money, marketers, chats, log (false = off).
alter table staff add column if not exists perms jsonb;

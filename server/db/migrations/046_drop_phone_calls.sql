-- The old calls to a normal phone and their call credit were removed from the app (internet calls stay).
-- Their two tables are no longer used, so they go. Each is only dropped when it is empty, so no record is
-- ever lost: if one still has rows, it is kept and the migration says so in the log.
-- Their indexes and id counters go with them. Nothing else points at them (no other table, trigger or job).
-- Kept on purpose: payments with purpose 'credit' (past receipts) and chat lines "Phone call · 3:12" (messages).
do $$
declare
  t text;
  n bigint;
begin
  foreach t in array array['phone_calls', 'call_credits'] loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('select count(*) from %I', t) into n;
    if n = 0 then
      execute format('drop table %I', t);
    else
      raise notice 'kept table % because it still has % rows', t, n;
    end if;
  end loop;
end $$;

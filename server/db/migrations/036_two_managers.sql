-- up to two active managers: the one-manager rule goes, and a check allows at most two
drop index if exists staff_one_manager;
create or replace function staff_two_managers() returns trigger language plpgsql as $$
begin
  if new.role = 'manager' and new.active then
    perform pg_advisory_xact_lock(hashtext('staff_managers')); -- two requests at once wait in turn
    if (select count(*) from staff where role = 'manager' and active and id <> new.id) >= 2 then
      raise exception 'AGENTX can have at most two managers' using errcode = '23505';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists staff_two_managers on staff;
create trigger staff_two_managers before insert or update of role, active on staff
  for each row execute function staff_two_managers();

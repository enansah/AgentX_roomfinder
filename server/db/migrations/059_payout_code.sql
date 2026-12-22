-- A code before changing where rent or hostel fees are paid to.
alter table login_codes drop constraint login_codes_purpose_check;
alter table login_codes add constraint login_codes_purpose_check
  check (purpose in ('signin', 'signup', 'phone', 'email', 'book', 'join', 'student', 'staff', 'partner', 'payout'));

-- When an account's number or email was last added or changed (null = the one it was made with).
-- The payout code never goes to one added in the last 24 hours, so someone on an open phone can't add their own first.
alter table users add column if not exists phone_at timestamptz;
alter table users add column if not exists email_at timestamptz;
create or replace function users_contact_at() returns trigger language plpgsql as $$
begin
  if new.phone is distinct from old.phone then new.phone_at := now(); end if;
  if lower(new.email) is distinct from lower(old.email) then new.email_at := now(); end if;
  return new;
end $$;
drop trigger if exists users_contact_at on users;
create trigger users_contact_at before update of phone, email on users for each row execute function users_contact_at();

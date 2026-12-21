-- Sign in with Google, with an email code, or with a number from another country.
-- Every account keeps at least one way in: a phone number or an email.
alter table users alter column phone drop not null;
alter table users add column if not exists email text;
alter table users add column if not exists google_id text;
create unique index if not exists users_email_key on users (lower(email));
create unique index if not exists users_google_key on users (google_id);
alter table users add constraint users_phone_or_email check (phone is not null or email is not null);

-- codes now go to an email too (the phone column holds the email then)
alter table login_codes drop constraint login_codes_purpose_check;
alter table login_codes add constraint login_codes_purpose_check
  check (purpose in ('signin', 'signup', 'phone', 'email', 'book', 'join', 'student', 'staff', 'partner'));

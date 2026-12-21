-- Other ways for a hostel student to sign in, kept by their phone number (the same at every hostel they join):
-- an email (confirmed with a code) and a linked Google account
create table if not exists student_logins (
  phone text primary key,
  email text,
  google_id text,
  created_at timestamptz not null default now()
);
create unique index if not exists student_logins_email_key on student_logins (lower(email));
create unique index if not exists student_logins_google_key on student_logins (google_id);

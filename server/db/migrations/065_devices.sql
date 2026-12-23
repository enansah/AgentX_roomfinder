-- Your devices: what each sign-in is on (e.g. "Chrome on Android"), when it was last used, and up to when this
-- device has seen the "New sign-in" notes. pid is the id the app uses to sign one out (the token hash never leaves the server).
alter table sessions
  add column if not exists pid uuid not null default gen_random_uuid(),
  add column if not exists device text,
  add column if not exists device_hash text,
  add column if not exists seen_at timestamptz,
  add column if not exists noted_at timestamptz not null default now();
alter table hostel_student_sessions
  add column if not exists pid uuid not null default gen_random_uuid(),
  add column if not exists device text,
  add column if not exists device_hash text,
  add column if not exists seen_at timestamptz,
  add column if not exists noted_at timestamptz not null default now();
alter table marketer_sessions
  add column if not exists pid uuid not null default gen_random_uuid(),
  add column if not exists device text,
  add column if not exists device_hash text,
  add column if not exists seen_at timestamptz,
  add column if not exists noted_at timestamptz not null default now();

-- devices an account has signed in on before: a sign-in on any other one is new. They go with the account.
-- told: the other devices were told about it
create table if not exists known_devices (
  id           bigserial primary key,
  user_id      bigint references users (id) on delete cascade,
  student_id   bigint references hostel_students (id) on delete cascade,
  marketer_id  bigint references marketers (id) on delete cascade,
  device_hash  text not null,
  name         text not null,
  told         boolean not null default false,
  first_at     timestamptz not null default now(),
  check (num_nonnulls(user_id, student_id, marketer_id) = 1),
  unique (user_id, device_hash),
  unique (student_id, device_hash),
  unique (marketer_id, device_hash)
);

-- whose phone an alert address is on, so signing a device out also stops its alerts
alter table push_subscriptions add column if not exists device_hash text;

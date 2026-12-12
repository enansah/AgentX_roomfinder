-- AGENTX staff site: team accounts (apart from tenant, landlord and hostel accounts)
create table if not exists staff (
  id          bigserial primary key,
  email       text not null,
  name        text not null,
  phone       text not null,
  role        text not null check (role in ('support', 'manager')),
  pw_hash     text not null,                                 -- scrypt, never the password itself
  photo_url   text,
  active      boolean not null default true,                 -- false when the manager removes their access
  away        boolean not null default false,                -- Online or Away (chats only go to Online people)
  invited_by  bigint references staff (id) on delete set null,
  last_seen   timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists staff_email_idx on staff (lower(email));
-- only one staff manager at a time
create unique index if not exists staff_one_manager on staff ((role)) where role = 'manager' and active;

-- signed-in staff devices: the cookie holds the token, the database only its hash
create table if not exists staff_sessions (
  token_hash  text primary key,
  staff_id    bigint not null references staff (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists staff_sessions_staff_idx on staff_sessions (staff_id);

-- invites a manager sends: the code works once, only with that email, for 7 days
create table if not exists staff_invites (
  id          bigserial primary key,
  code        text not null unique,
  email       text not null,
  name        text,
  role        text not null check (role in ('support', 'manager')),
  invited_by  bigint references staff (id) on delete set null,
  status      text not null default 'sent' check (status in ('sent', 'joined', 'cancelled')),
  sent_at     timestamptz not null default now(),
  expires_at  timestamptz not null,
  joined_at   timestamptz,
  staff_id    bigint references staff (id) on delete set null
);
create index if not exists staff_invites_email_idx on staff_invites (lower(email));

-- one-time links to set a new password (after a phone code, or sent by the manager)
create table if not exists staff_resets (
  token_hash  text primary key,
  staff_id    bigint not null references staff (id) on delete cascade,
  expires_at  timestamptz not null,
  used_at     timestamptz
);

-- wrong passwords, to lock sign-in for a while after too many
create table if not exists staff_fails (
  id     bigserial primary key,
  email  text not null,
  at     timestamptz not null default now()
);
create index if not exists staff_fails_email_idx on staff_fails (lower(email), at desc);

-- every staff action; rows can't be changed or deleted, so mistakes can be traced
create table if not exists staff_log (
  id        bigserial primary key,
  staff_id  bigint references staff (id),
  what      text not null,
  at        timestamptz not null default now()
);
create index if not exists staff_log_at_idx on staff_log (at desc);
create or replace function staff_log_keep() returns trigger language plpgsql as $$
begin
  raise exception 'The staff activity log cannot be changed or deleted';
end $$;
drop trigger if exists staff_log_keep on staff_log;
create trigger staff_log_keep before update or delete on staff_log for each row execute function staff_log_keep();

-- staff phone codes (sign in, reset, joining) use the same code table as everyone else
alter table login_codes drop constraint login_codes_purpose_check;
alter table login_codes add constraint login_codes_purpose_check check (purpose in ('signin', 'signup', 'phone', 'book', 'join', 'student', 'staff'));

-- staff can upload their own photo
alter table uploads add column if not exists staff_id bigint references staff (id) on delete set null;

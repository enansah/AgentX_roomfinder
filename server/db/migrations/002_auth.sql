-- Sign-up details on each user
alter table users
  add column marketer_code text,                              -- optional code from the marketer who brought them
  add column terms_at      timestamptz not null default now(), -- when they agreed to the terms
  add column verified      boolean not null default false;    -- Ghana Card + face check done (comes later)

-- One-time codes sent by SMS. Only a hash of the code is stored.
create table login_codes (
  id          bigserial primary key,
  phone       text not null,
  purpose     text not null check (purpose in ('signin', 'signup')),
  code_hash   text not null,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index login_codes_phone_idx on login_codes (phone, created_at desc);

-- Signed-in devices. The browser keeps the token in a cookie; we keep only its hash.
create table sessions (
  token_hash  text primary key,
  user_id     bigint not null references users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index sessions_user_idx on sessions (user_id);

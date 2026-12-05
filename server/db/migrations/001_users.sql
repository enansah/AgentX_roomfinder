-- Everyone who signs in to AGENTX Homes: landlords and tenants.
-- Phone number is the login (a code is sent by SMS). Ghana Card and face check come later.
create table users (
  id          bigserial primary key,
  phone       text not null unique,          -- 0XXXXXXXXX, stored without spaces
  name        text not null,
  role        text not null check (role in ('landlord', 'tenant')),
  photo_url   text,
  created_at  timestamptz not null default now()
);

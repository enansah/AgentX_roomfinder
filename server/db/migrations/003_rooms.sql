-- Rooms a landlord lists. The Add room form (next page) fills these in.
create table rooms (
  id               bigserial primary key,
  landlord_id      bigint not null references users (id) on delete cascade,

  -- where it is
  region           text not null,
  area             text not null,                 -- town or neighbourhood, e.g. East Legon
  lat              double precision,
  lng              double precision,
  gps_address      text,                          -- Ghana Post GPS, e.g. GA-183-8164

  -- the room
  type             text not null check (type in ('Single room', 'Chamber & hall', 'Self-contained', '2-bedroom apartment')),
  size             text check (size in ('small', 'medium', 'large')),
  price            integer not null check (price > 0),   -- rent per month in cedis
  advance_months   integer not null default 6 check (advance_months between 0 and 24),
  agreement_months integer not null default 12,
  rooms_count      integer not null default 1 check (rooms_count between 1 and 50), -- "rooms like this"

  -- what comes with it
  water            text check (water in ('inside', 'compound', 'none')),
  meter            text check (meter in ('own', 'shared')),
  washroom         text check (washroom in ('ensuite', 'shared')),
  kitchen          text check (kitchen in ('private', 'shared', 'none')),
  landlord_on_site boolean not null default false,
  road             text check (road in ('tarred', 'untarred')),
  phone            text,                          -- number tenants call, if not the account number
  agreement_url    text,                          -- tenancy agreement (photo or PDF), optional

  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  removed_at       timestamptz                    -- set when the landlord removes it; kept for records
);
create index rooms_landlord_idx on rooms (landlord_id) where removed_at is null;

-- Photos of each room: the room itself, kitchen, washroom, compound
create table room_photos (
  id          bigserial primary key,
  room_id     bigint not null references rooms (id) on delete cascade,
  kind        text not null check (kind in ('room', 'kitchen', 'washroom', 'compound')),
  url         text not null,
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);
create index room_photos_room_idx on room_photos (room_id, position);

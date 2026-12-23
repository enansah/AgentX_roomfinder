-- A room whose landlord is not at the house: the form is kept here, and someone at the house gets a link to add the
-- location (and the photos, if asked). It becomes a room only when the landlord checks it and publishes, so nothing
-- here ever shows to tenants.
create table if not exists room_asks (
  id            bigserial primary key,
  landlord_id   bigint not null references users (id) on delete cascade,
  token         text not null unique,                    -- in the link
  form          jsonb not null,                          -- the landlord's answers and own photos
  helper_name   text not null,
  helper_phone  text,                                    -- cleared once the link ends
  wants_photos  boolean not null default false,
  lat           double precision,                        -- what the person at the house sends
  lng           double precision,
  gps           text,
  photos        jsonb not null default '{}',             -- { room: [{ id, url }], kitchen: { id, url }, ... }
  uploads       integer not null default 0,              -- photos sent through the link, to cap them
  sms_count     integer not null default 0,
  expires_at    timestamptz not null,
  sent_at       timestamptz,                             -- the person tapped Send
  closed_at     timestamptz,                             -- published or cancelled
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists room_asks_landlord on room_asks (landlord_id, created_at desc);

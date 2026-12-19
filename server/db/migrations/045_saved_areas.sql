-- "New rooms" alerts: areas a renter saved on Find a room (at most 3 each), and the new rooms waiting to be told.
create table if not exists saved_areas (
  id           bigserial primary key,
  user_id      bigint not null references users(id) on delete cascade,
  region       text not null,
  area         text,                        -- a town or neighbourhood; null = the whole region
  lat          double precision,            -- the place's middle, for rooms nearby with another area name
  lng          double precision,
  max_price    integer,                     -- the budget then (GH₵ a month), or null
  room_type    text,                        -- one room type, or null for any
  created_at   timestamptz not null default now(),
  last_sent_at timestamptz                  -- at most one alert a day for each saved area
);
create index if not exists saved_areas_user on saved_areas (user_id);
create index if not exists saved_areas_region on saved_areas (region);

-- a new room that matched a saved area and hasn't been told yet (one alert a day sums them up)
create table if not exists saved_area_hits (
  saved_area_id bigint not null references saved_areas(id) on delete cascade,
  room_id       bigint not null references rooms(id) on delete cascade,
  created_at    timestamptz not null default now(),
  sent_at       timestamptz,
  primary key (saved_area_id, room_id)
);
create index if not exists saved_area_hits_waiting on saved_area_hits (saved_area_id) where sent_at is null;

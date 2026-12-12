-- AGENTX Hostels, part 8: Find a hostel.

-- hostels that are not on AGENTX yet: names and places from open map data (OpenStreetMap, Overture, Foursquare)
-- plus the ones the owner pinned. They show as grey pins until a manager claims one.
create table if not exists hostel_places (
  id bigserial primary key,
  key text not null unique,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  campuses text[] not null default '{}',
  buildings jsonb not null default '[]',
  sources text not null default '',
  source_ids text not null default '',
  updated_at timestamptz not null default now()
);
create index if not exists hostel_places_campuses on hostel_places using gin (campuses);

-- the grey place a manager claimed when they set up their hostel (its grey pin then stops showing)
alter table hostels add column if not exists place_id bigint references hostel_places (id) on delete set null;
create unique index if not exists hostels_place_id on hostels (place_id) where place_id is not null;

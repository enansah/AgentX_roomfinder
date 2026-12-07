-- AGENTX Hostels, part 1: a manager lists a hostel (7 steps) and runs it from a dashboard.

-- a 'hostel' account only runs hostels; landlords and tenants can run hostels too with the same account
alter table users drop constraint users_role_check;
alter table users add constraint users_role_check check (role in ('landlord', 'tenant', 'both', 'hostel'));

-- one row per hostel: its name, school, place, look, plan and the code students join with
create table if not exists hostels (
  id bigserial primary key,
  code text not null unique,                       -- e.g. UNITY-HOST-4821
  name text not null,
  campus text not null,                            -- the school it is near
  lat double precision,
  lng double precision,
  gps text not null,                               -- Ghana Post GPS address
  color text not null,
  grad text not null default '',                   -- gradient, or '' for a plain colour
  logo_url text,
  plan text not null check (plan in ('basic', 'pro')),
  pay_parts int not null default 2 check (pay_parts between 1 and 3),
  semester text not null,
  trial boolean not null default true,             -- first semester free
  marketer_code text,
  created_by bigint references users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- who runs each hostel (porters come in part 2)
create table if not exists hostel_staff (
  hostel_id bigint not null references hostels (id) on delete cascade,
  user_id bigint not null references users (id) on delete cascade,
  role text not null check (role in ('manager', 'porter')),
  created_at timestamptz not null default now(),
  primary key (hostel_id, user_id)
);
create index if not exists hostel_staff_user on hostel_staff (user_id);

-- every room: block letter, floor number, its name (G1, AF2 ...), beds and the fee per bed for a semester
create table if not exists hostel_rooms (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  block text not null,
  floor int not null,
  name text not null,
  beds int not null check (beds between 1 and 8),
  fee int not null check (fee >= 0),
  position int not null default 0
);
create index if not exists hostel_rooms_hostel on hostel_rooms (hostel_id, position);

-- pictures: of the hostel, or of a room size (bedroom, kitchen, bathroom); kitchen and bathroom say own, shared or none
create table if not exists hostel_photos (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  beds int,                                        -- null for pictures of the hostel
  slot text not null check (slot in ('hostel', 'bed', 'kitchen', 'bath')),
  use text check (use in ('own', 'shared', 'none')),
  url text,
  position int not null default 0
);
create index if not exists hostel_photos_hostel on hostel_photos (hostel_id);

-- house rules students accept
create table if not exists hostel_rules (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  text text not null,
  position int not null default 0
);
create index if not exists hostel_rules_hostel on hostel_rules (hostel_id, position);

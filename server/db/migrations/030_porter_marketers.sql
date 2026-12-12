-- Porters as marketers: a hostel porter asks from their profile; anyone on the staff team adds or declines.
-- The Support member who adds a porter earns a fixed 5% of AGENTX's share from that porter's accounts (first 12 months).
alter table marketers add column if not exists porter boolean not null default false;
alter table marketers add column if not exists user_id bigint unique references users (id) on delete set null;      -- the porter's account
alter table marketers add column if not exists share_staff_id bigint references staff (id) on delete set null;     -- earns the 5% (Support only)

create table if not exists marketer_asks (
  id           bigserial primary key,
  user_id      bigint not null references users (id) on delete cascade,
  hostel_id    bigint not null references hostels (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'added', 'declined')),
  staff_id     bigint references staff (id) on delete set null,       -- who added or declined
  marketer_id  bigint references marketers (id) on delete set null,
  created_at   timestamptz not null default now(),
  handled_at   timestamptz
);
-- one open request per porter
create unique index if not exists marketer_asks_open_idx on marketer_asks (user_id) where status = 'pending';
create index if not exists marketer_asks_user_idx on marketer_asks (user_id, created_at desc);

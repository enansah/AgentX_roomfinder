-- Tenants a landlord tracks rent for, whether or not their room is listed on AGENTX
create table tenants (
  id            bigserial primary key,
  landlord_id   bigint not null references users (id) on delete cascade,
  room_id       bigint references rooms (id) on delete set null,   -- the listed room, if any (counts it as rented)
  name          text not null,
  phone         text not null,
  room          text not null,                                     -- "Room 3, Adenta house"
  rent          integer not null check (rent > 0),                 -- cedis a month
  start_month   date not null,                                     -- first day of the month they moved in
  paid_months   integer not null default 0 check (paid_months >= 0), -- months paid from start_month
  invited_at    timestamptz,                                       -- last SMS invite to AGENTX
  user_id       bigint references users (id) on delete set null,   -- their AGENTX account once they join
  created_at    timestamptz not null default now(),
  left_at       timestamptz                                        -- moved out or removed; kept for receipts
);
create index tenants_landlord_idx on tenants (landlord_id) where left_at is null;
create index tenants_room_idx on tenants (room_id) where left_at is null;

-- Rent payments and their receipts
create table rent_payments (
  id          bigserial primary key,
  ref         text not null unique,                                -- receipt number, AGX-123456
  tenant_id   bigint not null references tenants (id) on delete cascade,
  months      integer not null check (months > 0),
  from_month  integer not null,                                    -- months after start_month this payment starts at
  amount      integer not null check (amount > 0),
  source      text not null check (source in ('app', 'bank', 'cash', 'before')),
  method      text not null,
  paid_at     timestamptz not null default now()
);
create index rent_payments_tenant_idx on rent_payments (tenant_id);

-- SMS a landlord used for reminders, per month (20 free a month)
create table sms_usage (
  landlord_id bigint not null references users (id) on delete cascade,
  month       date not null,
  used        integer not null default 0,
  primary key (landlord_id, month)
);

-- A landlord who also rents a room is 'both'
alter table users drop constraint users_role_check;
alter table users add constraint users_role_check check (role in ('landlord', 'tenant', 'both'));

-- codes for booking a room and for joining from an invite
alter table login_codes drop constraint login_codes_purpose_check;
alter table login_codes add constraint login_codes_purpose_check check (purpose in ('signin', 'signup', 'phone', 'book', 'join'));

-- bank slip photos sent with a bank transfer
alter table uploads drop constraint uploads_kind_check;
alter table uploads add constraint uploads_kind_check check (kind in ('photo', 'agreement', 'idcard', 'face', 'slip'));

-- a join link from an accepted request works until this time (invites from Add tenant have none)
alter table tenants add column link_until timestamptz;

-- People who booked a room, or said they moved in. Declined requests are deleted.
create table room_requests (
  id           bigserial primary key,
  room_id      bigint not null references rooms (id) on delete cascade,
  landlord_id  bigint not null references users (id) on delete cascade,
  name         text not null,
  phone        text not null,
  kind         text not null default 'book' check (kind in ('book', 'movein')),
  user_id      bigint references users (id) on delete set null,    -- signed in when they asked
  tenant_id    bigint references tenants (id) on delete set null,  -- set once the landlord accepts
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz
);
create index room_requests_landlord_idx on room_requests (landlord_id);
create index room_requests_phone_idx on room_requests (phone);

-- Reports on listings. AGENTX staff check them.
create table reports (
  id          bigserial primary key,
  room_id     bigint references rooms (id) on delete set null,
  user_id     bigint references users (id) on delete set null,     -- empty when sent without an account
  reason      text not null,
  note        text,
  status      text not null default 'open' check (status in ('open', 'done')),
  created_at  timestamptz not null default now()
);
create index reports_user_idx on reports (user_id);

-- Rent a tenant says they paid by bank transfer. It counts once the landlord confirms it.
create table bank_claims (
  id           bigserial primary key,
  tenant_id    bigint not null references tenants (id) on delete cascade,
  months       integer not null check (months > 0),
  amount       integer not null check (amount > 0),
  ref          text not null,
  slip_id      bigint references uploads (id) on delete set null,
  status       text not null default 'waiting' check (status in ('waiting', 'ok', 'no')),
  created_at   timestamptz not null default now(),
  answered_at  timestamptz
);
create index bank_claims_tenant_idx on bank_claims (tenant_id);

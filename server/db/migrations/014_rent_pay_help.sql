-- Rent paid by MoMo through AGENTX, "Tell me when it's free" alerts, and Rate AGENTX feedback.

-- rent is a payment purpose too; it belongs to a tenancy, and AGENTX's share is kept apart
alter table payments drop constraint payments_purpose_check;
alter table payments add constraint payments_purpose_check check (purpose in ('plan', 'sms', 'boost', 'rent'));
alter table payments add column if not exists tenant_id bigint references tenants (id) on delete set null;
alter table payments add column if not exists fee numeric(12, 2) not null default 0; -- AGENTX's 2% on Homes rent (0 while the landlord's plan is paid)

-- the landlord's account at the payment provider that rent is paid into, and the payout it was made for
alter table users add column if not exists pay_subaccount text;
alter table users add column if not exists pay_subaccount_for text;

-- when we last asked a landlord to add a payout account because a tenant wanted to pay (at most once a day)
alter table tenants add column if not exists payout_asked_at timestamptz;

-- people waiting for a room in a full listing; one SMS when a room is free, then the alert is removed
create table if not exists room_watches (
  room_id bigint not null references rooms (id) on delete cascade,
  user_id bigint not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- Rate AGENTX: stars, optional tags and a note; the AGENTX team reads them on the staff pages
create table if not exists feedback (
  id bigserial primary key,
  user_id bigint references users (id) on delete set null,
  stars int not null check (stars between 1 and 5),
  tags text[] not null default '{}',
  note text,
  created_at timestamptz not null default now()
);

-- the payment charge on rent paid in the app, shown on the receipt; and which payment made the receipt
alter table rent_payments add column if not exists charge numeric(12, 2) not null default 0;
alter table payments add column if not exists rent_ref text;

-- Marketers: people who bring landlords and hostels to AGENTX and earn 16% of what AGENTX earns from each
-- account for its first 12 months. The staff team adds them; only the manager pays them, by MoMo.
create table if not exists marketers (
  id          bigserial primary key,
  name        text not null,
  phone       text not null unique,                             -- their MoMo number, 0XXXXXXXXX
  network     text not null check (network in ('mtn', 'telecel', 'at')),
  code        text not null unique,                             -- e.g. MK-YAW24, typed at sign-up
  rate        numeric(5, 2) not null default 16,                -- % of what AGENTX earns from their accounts
  added_by    bigint references staff (id) on delete set null,
  asked_at    timestamptz,                                      -- asked to be paid (from their own pages, later)
  created_at  timestamptz not null default now()
);

-- the account a marketer brought in (set once, at sign-up, from a valid code)
alter table users add column if not exists marketer_id bigint references marketers (id) on delete set null;
alter table hostels add column if not exists marketer_id bigint references marketers (id) on delete set null;
create index if not exists users_marketer_idx on users (marketer_id) where marketer_id is not null;
create index if not exists hostels_marketer_idx on hostels (marketer_id) where marketer_id is not null;

-- money sent to a marketer's MoMo
create table if not exists marketer_payouts (
  id           bigserial primary key,
  marketer_id  bigint not null references marketers (id) on delete restrict,
  ref          text not null unique,                           -- our reference, sent to the payment provider
  amount       numeric(10, 2) not null check (amount > 0),
  network      text not null,
  phone        text not null,
  status       text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  fail_reason  text,
  transfer     text,                                           -- the provider's transfer code
  staff_id     bigint references staff (id) on delete set null,
  created_at   timestamptz not null default now(),
  paid_at      timestamptz
);
create index if not exists marketer_payouts_idx on marketer_payouts (marketer_id, created_at desc);

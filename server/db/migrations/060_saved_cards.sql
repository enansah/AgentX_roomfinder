-- Cards saved with the payment provider (Paystack) that renew a landlord's or hostel's plan by themselves.
-- Only the provider's code for the card is kept, never the card number.
create table if not exists saved_cards (
  id          bigserial primary key,
  user_id     bigint unique references users (id) on delete cascade,    -- a landlord's plan
  hostel_id   bigint unique references hostels (id) on delete cascade,  -- or a hostel's plan
  added_by    bigint references users (id) on delete cascade,           -- whose card it is; a hostel's stops when they are no longer its manager
  auth_code   text not null,                    -- the provider's code, works only with our secret key
  email       text not null,                    -- the email the card was first paid with; every charge needs the same one
  brand       text not null default '',
  last4       text not null default '',
  exp_month   text not null default '',
  exp_year    text not null default '',
  auto_on     boolean not null default true,    -- renewal on or off
  remind_key  text,                             -- the renewal the 3-day reminder was sent for
  try_key     text,                             -- the renewal being charged: how many tries, and from when
  tries       integer not null default 0,
  try_from    timestamptz,
  fail        text,                             -- why the last charge did not go through
  created_at  timestamptz not null default now(),
  check (num_nonnulls(user_id, hostel_id) = 1)
);

-- payments by card, and the ones the renewal job makes
alter table payments drop constraint if exists payments_network_check;
alter table payments add constraint payments_network_check check (network in ('mtn', 'telecel', 'at', 'card'));
alter table payments add column if not exists auto boolean not null default false;
alter table payments add column if not exists renew_key text;                        -- the month or semester it renews
alter table payments add column if not exists card_saved boolean not null default false;
alter table payments add column if not exists auth_url text;                         -- the bank wants the payer to approve here
-- the same month or semester is never charged twice
create unique index if not exists payments_renew_user on payments (user_id, renew_key) where auto and hostel_id is null and status in ('pending', 'success');
create unique index if not exists payments_renew_hostel on payments (hostel_id, renew_key) where auto and hostel_id is not null and status in ('pending', 'success');

-- how many times a landlord said "Not now" to setting up automatic payment on Home
alter table users add column if not exists card_ask integer not null default 0;

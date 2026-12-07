-- Payments landlords make to AGENTX by MoMo (plan, SMS packs; boosts later), and what they bought
create table payments (
  id            bigserial primary key,
  ref           text not null unique,                              -- our reference, sent to the payment provider
  user_id       bigint references users (id) on delete set null,   -- kept for 6 years even if the account is deleted
  purpose       text not null check (purpose in ('plan', 'sms')),
  qty           integer not null check (qty > 0),                  -- months of plan, or SMS bought
  amount        numeric(10, 2) not null,                           -- price before the payment charge
  charge        numeric(10, 2) not null,                           -- the provider's 1.95%, paid by the buyer
  total         numeric(10, 2) not null,
  network       text not null check (network in ('mtn', 'telecel', 'at')),
  phone         text not null,
  status        text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  fail_reason   text,                                              -- declined, low, timeout, cancelled
  sim           text,                                              -- development only: what the stand-in answers
  created_at    timestamptz not null default now(),
  paid_at       timestamptz,
  applied_at    timestamptz                                        -- when the plan or SMS was added (once)
);
create index payments_user_idx on payments (user_id, created_at desc);

-- the plan is paid up to here; empty during the free month
alter table users add column plan_paid_until timestamptz;
-- SMS bought on top of the 20 free a month; they never run out
alter table users add column sms_extra integer not null default 0 check (sms_extra >= 0);

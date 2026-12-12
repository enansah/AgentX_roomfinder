-- Staff pay (the manager sets it on the Team page): monthly pay, the support bonus, and a % share of what
-- AGENTX earns from accounts brought in by the marketers a Support member added. The manager earns none.
alter table staff add column if not exists pay_monthly numeric(10, 2) not null default 0;
alter table staff add column if not exists pay_on boolean not null default true;            -- monthly pay switched on

-- the % share over time: a change only counts for payments after it
create table if not exists staff_share_rates (
  id        bigserial primary key,
  staff_id  bigint not null references staff (id) on delete cascade,
  pct       numeric(5, 2) not null check (pct >= 0 and pct <= 50),
  from_at   timestamptz not null default now()
);
create index if not exists staff_share_rates_idx on staff_share_rates (staff_id, from_at);

-- one support bonus rule for everyone
create table if not exists pay_rules (
  id           int primary key default 1 check (id = 1),
  bonus        numeric(10, 2) not null default 0,       -- 0 = no bonus
  bonus_stars  numeric(2, 1) not null default 4.5,      -- lowest average live chat rating
  bonus_reply  int not null default 5                   -- longest average first reply, in minutes
);
insert into pay_rules (id) values (1) on conflict do nothing;

-- money sent to a staff member's MoMo
create table if not exists staff_payouts (
  id           bigserial primary key,
  staff_id     bigint not null references staff (id) on delete restrict,
  kind         text not null check (kind in ('monthly', 'bonus', 'share')),
  month        text,                                     -- '2026-12' for monthly pay and the bonus
  ref          text not null unique,
  amount       numeric(10, 2) not null check (amount > 0),
  network      text not null,
  phone        text not null,
  status       text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  fail_reason  text,
  transfer     text,
  by_staff     bigint references staff (id) on delete set null,   -- null when the Monday run sent it
  created_at   timestamptz not null default now(),
  paid_at      timestamptz
);
create index if not exists staff_payouts_idx on staff_payouts (staff_id, created_at desc);
-- monthly pay and the bonus go out once a month per person (a failed one can be tried again)
create unique index if not exists staff_payouts_month_idx on staff_payouts (staff_id, kind, month) where status <> 'failed' and kind <> 'share';

-- marketer payouts sent by the Monday run have no staff member
alter table marketer_payouts add column if not exists auto boolean not null default false;

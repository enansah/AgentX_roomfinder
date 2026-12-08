-- AGENTX Hostels, part 2: students, payments, notices, SMS count and where fees are paid to.

-- SMS: the plan gives some per bed each semester (used first); bought SMS carry over
alter table hostels add column if not exists sms_used int not null default 0;
alter table hostels add column if not exists sms_extra int not null default 0;
-- the join SMS to everyone goes once
alter table hostels add column if not exists join_bulk_at timestamptz;
alter table hostels add column if not exists join_bulk_n int not null default 0;
-- where fees paid in the app go: MoMo (network + number) or bank (bank + account number)
alter table hostels add column if not exists payout_kind text check (payout_kind in ('momo', 'bank'));
alter table hostels add column if not exists payout_network text;
alter table hostels add column if not exists payout_bank text;
alter table hostels add column if not exists payout_number text;

-- one row per student in a bed
create table if not exists hostel_students (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  room_id bigint not null references hostel_rooms (id) on delete restrict,
  bed int not null check (bed between 1 and 8),
  name text not null,
  phone text not null,
  fee numeric(10, 2) not null default 0,           -- the room's fee when they were added
  sent_to text not null default '',                -- the number the join SMS went to ('' = not sent yet)
  joined boolean not null default false,
  rules_at timestamptz,                            -- when they accepted the house rules
  coming_back text not null default '' check (coming_back in ('', 'yes', 'no')),
  created_at timestamptz not null default now(),
  unique (hostel_id, phone),
  unique (room_id, bed)
);
create index if not exists hostel_students_hostel on hostel_students (hostel_id);

-- payments recorded by staff (cash, bank deposit, MoMo to the hostel) or made in the app
create table if not exists hostel_payments (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  student_id bigint not null references hostel_students (id) on delete cascade,
  amount numeric(10, 2) not null check (amount > 0),
  how text not null check (how in ('cash', 'bank', 'momo', 'app')),
  by_name text not null,                           -- who recorded it, e.g. "Grace Test (manager)"
  created_at timestamptz not null default now()
);
create index if not exists hostel_payments_student on hostel_payments (student_id, created_at desc);

-- notices to every student or one block
create table if not exists hostel_notices (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  text text not null,
  to_block text not null default 'all',            -- 'all' or a block letter
  sms boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists hostel_notices_hostel on hostel_notices (hostel_id, created_at desc);

-- which students have seen a notice (filled once students have the app)
create table if not exists hostel_notice_seen (
  notice_id bigint not null references hostel_notices (id) on delete cascade,
  student_id bigint not null references hostel_students (id) on delete cascade,
  primary key (notice_id, student_id)
);

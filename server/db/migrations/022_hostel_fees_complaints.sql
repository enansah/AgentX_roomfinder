-- AGENTX Hostels, part 7: students pay fees in the app, tell the hostel about bank payments, and report problems.

-- fees paid in the app are MoMo payments like rent; they go straight to the hostel's payout account
alter table payments drop constraint payments_purpose_check;
alter table payments add constraint payments_purpose_check check (purpose in ('plan', 'sms', 'boost', 'rent', 'credit', 'fee'));
alter table payments add column if not exists hostel_id bigint references hostels (id) on delete set null;
alter table payments add column if not exists student_id bigint references hostel_students (id) on delete set null;

-- the hostel's account at the payment provider that fees are paid into, and the payout it was made for
alter table hostels add column if not exists pay_subaccount text;
alter table hostels add column if not exists pay_subaccount_for text;

-- the payment's reference on receipts (the app payment, or the bank reference a manager confirmed)
alter table hostel_payments add column if not exists ref text;

-- bank payments a student says they made: a deposit at the bank, or a transfer from their bank app
create table if not exists hostel_bank_claims (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  student_id bigint not null references hostel_students (id) on delete cascade,
  amount numeric(10, 2) not null check (amount > 0),
  ref text not null,                               -- teller slip number or bank transaction ID
  slip_url text,                                   -- optional photo of the bank slip
  via text not null default 'deposit' check (via in ('deposit', 'transfer')),
  status text not null default 'waiting' check (status in ('waiting', 'ok', 'no')),
  sem_id bigint,
  done_by text,                                    -- who confirmed it or said it was not received
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists hostel_bank_claims_hostel on hostel_bank_claims (hostel_id, status, created_at desc);
create index if not exists hostel_bank_claims_student on hostel_bank_claims (student_id, created_at desc);

-- problems students report: sent, seen by the hostel, then fixed
create table if not exists hostel_issues (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  student_id bigint references hostel_students (id) on delete set null,
  kind text not null check (kind in ('Water', 'Light', 'Plumbing', 'Furniture', 'Security', 'Other')),
  text text not null,
  status text not null default 'sent' check (status in ('sent', 'seen', 'fixed')),
  sem_id bigint,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  fixed_at timestamptz
);
create index if not exists hostel_issues_hostel on hostel_issues (hostel_id, status, created_at desc);
create index if not exists hostel_issues_student on hostel_issues (student_id, created_at desc);

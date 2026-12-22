-- A hostel can save a card before any bill: a small payment (GH₵1) that is taken off its next bill.
alter table payments drop constraint payments_purpose_check;
alter table payments add constraint payments_purpose_check
  check (purpose in ('plan', 'sms', 'boost', 'rent', 'credit', 'fee', 'hbill', 'hpro', 'hsms', 'hcard'));
alter table payments add column if not exists credit numeric(10, 2) not null default 0;     -- taken off this bill, already paid with the card
alter table hostels add column if not exists plan_credit numeric(10, 2) not null default 0; -- waiting for the next bill

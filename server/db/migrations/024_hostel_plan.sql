-- AGENTX Hostels, part 9: the manager's plan, buying SMS and the semester bill.

-- hostel payments to AGENTX: the semester bill (hbill), moving up to Pro (hpro) and extra SMS (hsms)
alter table payments drop constraint payments_purpose_check;
alter table payments add constraint payments_purpose_check
  check (purpose in ('plan', 'sms', 'boost', 'rent', 'credit', 'fee', 'hbill', 'hpro', 'hsms'));

-- bill: what the hostel owes for this semester's plan (null when nothing is owed; paid tools pause while set)
-- plan_next: a move down to Basic waits for the next semester
-- reminded: the last plan reminder sent, so each goes once
alter table hostels add column if not exists bill numeric(10, 2);
alter table hostels add column if not exists plan_next text check (plan_next in ('basic', 'pro'));
alter table hostels add column if not exists reminded text not null default '';

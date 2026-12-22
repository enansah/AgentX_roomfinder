-- Which semesters are paid, and for which plan: {"20262": "basic"} is 2026/27 Semester 2 on Basic.
-- A bill is paid only when the money covers it; anything else waits in plan_credit for the bill.
alter table hostels add column if not exists sem_paid jsonb not null default '{}';
update hostels h set sem_paid = x.paid
  from (select p.hostel_id, jsonb_object_agg(p.qty::text, g.plan) as paid
          from (select distinct hostel_id, qty from payments where purpose = 'hbill' and status = 'success' and hostel_id is not null) p
          join hostels g on g.id = p.hostel_id group by p.hostel_id) x
 where x.hostel_id = h.id and h.sem_paid = '{}';
-- true when a hostel payment did not finish a bill: the money comes off the bill that is left, or the next one
alter table payments add column if not exists kept boolean not null default false;

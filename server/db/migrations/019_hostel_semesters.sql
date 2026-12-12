-- AGENTX Hostels, part 4: semesters. Ending one saves it in Records by year; the most recent can be reopened.

-- one row per semester; the running one has no ended_at. An ended one keeps its totals, a row per student,
-- and what is needed to reopen it (snap)
create table if not exists hostel_semesters (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  label text not null,                             -- 2026/27 · Semester 1
  year int not null,                               -- 2026 for 2026/27
  sem_no int not null check (sem_no in (1, 2)),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  cancelled boolean not null default false,        -- cancelled when the one before it was reopened
  moved_to text,                                   -- the semester its payments moved back to
  expected numeric(12, 2) not null default 0,
  collected numeric(12, 2) not null default 0,
  owed numeric(12, 2) not null default 0,
  rows jsonb not null default '[]',                -- [{ name, room, due, paid, owed, left }]
  snap jsonb                                       -- students' debt, answers and beds, trial and asked, for reopening
);
create index if not exists hostel_semesters_hostel on hostel_semesters (hostel_id, ended_at desc);

-- the running semester, and when everyone was asked if they are coming back
alter table hostels add column if not exists cur_sem bigint references hostel_semesters (id) on delete set null;
alter table hostels add column if not exists sem_year int not null default 2026;
alter table hostels add column if not exists sem_no int not null default 1;
alter table hostels add column if not exists asked_at timestamptz;

-- payments belong to a semester; students carry what they still owe from the last one
alter table hostel_payments add column if not exists sem_id bigint references hostel_semesters (id) on delete set null;
alter table hostel_students add column if not exists debt numeric(10, 2) not null default 0;

-- leaving students stay on record (left_at) without a bed, so a reopened semester can bring them back
alter table hostel_students add column if not exists left_at timestamptz;
alter table hostel_students alter column room_id drop not null;
alter table hostel_students alter column bed drop not null;
alter table hostel_students drop constraint if exists hostel_students_hostel_id_phone_key;
alter table hostel_students drop constraint if exists hostel_students_room_id_bed_key;
create unique index if not exists hostel_students_phone_in on hostel_students (hostel_id, phone) where left_at is null;
create unique index if not exists hostel_students_bed_in on hostel_students (room_id, bed) where left_at is null and room_id is not null;

-- hostels made before this: their first semester row, and their payments in it
update hostels
   set sem_year = coalesce(substring(semester from '^(\d{4})')::int, 2026),
       sem_no = coalesce(substring(semester from 'Semester (\d)')::int, 1)
 where cur_sem is null;
insert into hostel_semesters (hostel_id, label, year, sem_no, started_at)
select id, semester, sem_year, sem_no, created_at from hostels where cur_sem is null;
update hostels h set cur_sem = s.id from hostel_semesters s where s.hostel_id = h.id and s.ended_at is null and h.cur_sem is null;
update hostel_payments p set sem_id = h.cur_sem from hostels h where h.id = p.hostel_id and p.sem_id is null;

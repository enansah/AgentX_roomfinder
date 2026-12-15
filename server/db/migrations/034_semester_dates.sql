-- A hostel can say when its semester started and ends. Empty means the usual dates (mid-December or end of May).
alter table hostel_semesters add column if not exists start_on date;
alter table hostel_semesters add column if not exists end_on date;

-- the running semester's dates, kept on the hostel too, for the plan and its reminders
alter table hostels add column if not exists sem_start date;
alter table hostels add column if not exists sem_end date;

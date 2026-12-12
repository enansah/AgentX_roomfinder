-- AGENTX Hostels, part 6: students sign in with the hostel code or their number and use their own dashboard.

-- what a student did in the app: agreed to the terms, asked for a new name, their photo and which alerts they want
alter table hostel_students add column if not exists terms_at timestamptz;
alter table hostel_students add column if not exists name_req text;
alter table hostel_students add column if not exists photo_url text;
alter table hostel_students add column if not exists alerts jsonb not null default '{"notices": true, "fees": true, "issues": true}';

-- students get their own 6-digit codes
alter table login_codes drop constraint login_codes_purpose_check;
alter table login_codes add constraint login_codes_purpose_check check (purpose in ('signin', 'signup', 'phone', 'book', 'join', 'student'));

-- signed-in student devices: like sessions, but for a student in a hostel (students have no AGENTX account)
create table if not exists hostel_student_sessions (
  token_hash text primary key,
  student_id bigint not null references hostel_students (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists hostel_student_sessions_student on hostel_student_sessions (student_id);

-- students upload their own photo
alter table uploads alter column user_id drop not null;
alter table uploads add column if not exists student_id bigint references hostel_students (id) on delete cascade;

-- Rate AGENTX from students
alter table feedback add column if not exists student_id bigint references hostel_students (id) on delete set null;

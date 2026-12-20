-- Reviews of landlords and hostels, written after a real stay: a tenant linked to a landlord through the app,
-- or a student with a bed in a hostel. One review per stay (per semester for students), editable for 30 days.
-- The landlord or hostel manager can post one public reply and report a review; the AGENTX staff can hide it.
create table if not exists reviews (
  id             bigserial primary key,
  kind           text not null check (kind in ('landlord', 'hostel')),
  -- a landlord review: the landlord, the room (if it was listed) and the tenancy it comes from
  landlord_id    bigint references users (id) on delete cascade,
  room_id        bigint references rooms (id) on delete set null,
  tenant_id      bigint references tenants (id) on delete set null,
  -- a hostel review: the hostel, the student and the semester
  hostel_id      bigint references hostels (id) on delete cascade,
  student_id     bigint references hostel_students (id) on delete set null,
  sem_id         bigint references hostel_semesters (id) on delete set null,
  -- who wrote it: their account (renters) and how they are shown ("Ama S.", "Stayed 2025–2026")
  author_id      bigint references users (id) on delete set null,
  author_name    text not null,
  stay           text not null,
  stars          int not null check (stars between 1 and 5),
  scores         jsonb not null default '{}',     -- quick scores, 1 to 5 each: { honest: 4, repairs: 3, ... }
  body           text not null default '' check (length(body) <= 500),
  -- the one public reply from the landlord or hostel manager
  reply          text check (length(reply) <= 500),
  reply_at       timestamptz,
  -- reported by the landlord or manager; the staff decide
  reported_at    timestamptz,
  report_reason  text check (report_reason in ('abusive', 'false', 'personal')),
  report_note    text,
  report_done_at timestamptz,
  -- hidden from everyone but its author: by the staff, or by itself when the text has a phone number or email
  hidden_at      timestamptz,
  hidden_by      bigint references staff (id) on delete set null,
  hidden_reason  text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((kind = 'landlord' and landlord_id is not null) or (kind = 'hostel' and hostel_id is not null))
);
-- one review per tenancy, and one per student each semester
create unique index if not exists reviews_one_tenancy on reviews (tenant_id) where tenant_id is not null;
create unique index if not exists reviews_one_student_sem on reviews (student_id, coalesce(sem_id, 0)) where student_id is not null;
create index if not exists reviews_landlord on reviews (landlord_id, created_at desc) where kind = 'landlord';
create index if not exists reviews_hostel on reviews (hostel_id, created_at desc) where kind = 'hostel';
create index if not exists reviews_reported on reviews (reported_at) where reported_at is not null and report_done_at is null;

-- "How was your stay?": asked once, then once more two weeks later if ignored, never again
alter table tenants add column if not exists review_asks int not null default 0;
alter table tenants add column if not exists review_asked_at timestamptz;
alter table hostel_students add column if not exists review_asks int not null default 0;
alter table hostel_students add column if not exists review_asked_at timestamptz;

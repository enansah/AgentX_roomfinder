-- AGENTX Hostels, part 3: porters with their own duties, visitors at the gate, and changes to staff details.

-- porters: when they first signed in, and what the manager lets each one do (all on to start)
alter table hostel_staff add column if not exists joined_at timestamptz;
alter table hostel_staff add column if not exists can_fees boolean not null default true;     -- record payments, send fee reminders
alter table hostel_staff add column if not exists can_totals boolean not null default true;   -- see the money collected
alter table hostel_staff add column if not exists can_notices boolean not null default true;  -- post notices
alter table hostel_staff add column if not exists can_add boolean not null default true;      -- add students
alter table hostel_staff add column if not exists can_rooms boolean not null default true;    -- edit room names
-- managers count as joined from the start
update hostel_staff set joined_at = created_at where role = 'manager' and joined_at is null;

-- visitors signed in at the gate, and when they left
create table if not exists hostel_visitors (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  name text not null,
  visiting text not null,
  by_user bigint references users (id) on delete set null,
  in_at timestamptz not null default now(),
  out_at timestamptz
);
create index if not exists hostel_visitors_hostel on hostel_visitors (hostel_id, in_at desc);

-- "Grace (manager) changed their phone number to ..." for the manager to see
create table if not exists hostel_changes (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists hostel_changes_hostel on hostel_changes (hostel_id, created_at desc);

-- Chat and internet calls between students and a hostel, with no student account.
-- The student is a guest: their phone or browser keeps a private key (a cookie); only its hash is kept here.

create table if not exists hostel_guests (
  id bigserial primary key,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

-- one chat per guest and hostel; name is what the guest asked the hostel to call them
create table if not exists hostel_chats (
  id bigserial primary key,
  hostel_id bigint not null references hostels (id) on delete cascade,
  guest_id bigint not null references hostel_guests (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  blocked_at timestamptz,
  unique (hostel_id, guest_id)
);
create index if not exists hostel_chats_hostel on hostel_chats (hostel_id, last_at desc);
create index if not exists hostel_chats_last on hostel_chats (last_at);

-- messages and call lines; staff_id is who at the hostel wrote it (null for the guest's own)
create table if not exists hostel_chat_msgs (
  id bigserial primary key,
  chat_id bigint not null references hostel_chats (id) on delete cascade,
  from_guest boolean not null,
  staff_id bigint references users (id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'call')),
  body text not null default '',
  call_secs int,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists hostel_chat_msgs_chat on hostel_chat_msgs (chat_id, id);

-- porters answer students' chats and calls only when the manager turns this on
alter table hostel_staff add column if not exists can_chat boolean not null default false;

-- guests can turn on phone alerts for hostel replies
alter table push_subscriptions drop constraint if exists push_subscriptions_kind_check;
alter table push_subscriptions add constraint push_subscriptions_kind_check check (kind in ('user', 'student', 'staff', 'marketer', 'guest'));

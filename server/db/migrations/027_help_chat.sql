-- Staff site part 3: Help live chat (people in the app <-> the AGENTX team) and Team chat

-- who may answer people's chats (the manager always can); when each person last read Team chat
alter table staff add column if not exists chat_access boolean not null default true;
alter table staff add column if not exists team_read_at timestamptz;

-- one help chat: from an app account or a hostel student; waiting for the team, open with someone, or solved
create table if not exists support_chats (
  id             bigserial primary key,
  user_id        bigint references users (id) on delete cascade,
  student_id     bigint references hostel_students (id) on delete cascade,
  status         text not null default 'waiting' check (status in ('waiting', 'open', 'solved')),
  assignee       bigint references staff (id) on delete set null,
  solved_by      text,                       -- 'user', 'auto' or the staff member's name
  solved_at      timestamptz,
  stars          int check (stars between 1 and 5),
  user_read_at   timestamptz,
  staff_read_at  timestamptz,
  first_reply_at timestamptz,               -- the team's first reply (average reply time)
  sms_at         timestamptz,               -- last "the team replied" SMS, so it is not sent for every message
  created_at     timestamptz not null default now(),
  last_at        timestamptz not null default now(),
  check ((user_id is null) <> (student_id is null))
);
create index if not exists support_chats_user_idx on support_chats (user_id);
create index if not exists support_chats_student_idx on support_chats (student_id);
create index if not exists support_chats_status_idx on support_chats (status, assignee);

-- messages in a help chat: from the person, from staff, private staff notes, and system lines
create table if not exists support_messages (
  id         bigserial primary key,
  chat_id    bigint not null references support_chats (id) on delete cascade,
  kind       text not null check (kind in ('user', 'staff', 'note', 'system')),
  staff_id   bigint references staff (id) on delete set null,
  body       text not null,
  created_at timestamptz not null default now()
);
create index if not exists support_messages_chat_idx on support_messages (chat_id, created_at);

-- Team chat: one room for the whole staff team
create table if not exists team_messages (
  id         bigserial primary key,
  staff_id   bigint references staff (id) on delete set null,
  body       text not null,
  created_at timestamptz not null default now()
);

-- stars at the end of a help chat go to Ratings
alter table feedback add column if not exists chat_id bigint references support_chats (id) on delete set null;

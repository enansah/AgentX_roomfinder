-- "Notify me when they reply": a person waiting in a help chat (the AGENTX team) or a room chat (a landlord)
-- leaves an email; the first reply after that sends one email, then the request is done. Requests last 7 days.
-- kind 'help': chat_id is a support_chats id; kind 'chat': chat_id is a chats id.
-- The person is user_id (app account) or student_id (hostel student, help chats only).
create table if not exists reply_notify (
  id bigserial primary key,
  kind text not null check (kind in ('help', 'chat')),
  chat_id bigint not null,
  user_id bigint references users (id) on delete cascade,
  student_id bigint references hostel_students (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  sent_at timestamptz,
  cancelled_at timestamptz,
  check ((user_id is null) <> (student_id is null))
);
-- the live request for a chat, found when a reply comes in
create index if not exists reply_notify_live_idx on reply_notify (kind, chat_id) where sent_at is null and cancelled_at is null;

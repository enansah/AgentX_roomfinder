-- Call credit: minutes bought by MoMo to ring a landlord's normal phone when the free internet call can't connect.

-- credit is a payment purpose too
alter table payments drop constraint payments_purpose_check;
alter table payments add constraint payments_purpose_check check (purpose in ('plan', 'sms', 'boost', 'rent', 'credit'));

-- each pack bought: its minutes last 30 days; calls use the oldest pack first
create table if not exists call_credits (
  id bigserial primary key,
  user_id bigint not null references users (id) on delete cascade,
  minutes int not null check (minutes > 0),
  used int not null default 0,
  expires_at timestamptz not null,
  payment_id bigint references payments (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists call_credits_user on call_credits (user_id, expires_at);

-- phone calls made with credit (from a chat about a room); minutes are counted when the call ends
create table if not exists phone_calls (
  id bigserial primary key,
  chat_id bigint not null references chats (id) on delete cascade,
  caller_id bigint not null references users (id) on delete cascade,
  max_secs int not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  secs int,
  minutes int not null default 0
);

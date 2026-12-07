-- Chats between renters and landlords about a room, and the calls made from them.

-- when each user last had AGENTX open (for "last seen")
alter table users add column if not exists last_seen timestamptz;

-- one chat per renter per room
create table if not exists chats (
  id bigserial primary key,
  room_id bigint not null references rooms(id) on delete cascade,
  renter_id bigint not null references users(id) on delete cascade,
  landlord_id bigint not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  unique (room_id, renter_id)
);
create index if not exists chats_renter_idx on chats (renter_id, last_at desc);
create index if not exists chats_landlord_idx on chats (landlord_id, last_at desc);

-- messages, and call lines ("Missed call", "Call · 3:12")
create table if not exists messages (
  id bigserial primary key,
  chat_id bigint not null references chats(id) on delete cascade,
  sender_id bigint not null references users(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'call')),
  body text not null default '',
  call_secs int,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  read_at timestamptz
);
create index if not exists messages_chat_idx on messages (chat_id, id);
create index if not exists messages_unread_idx on messages (chat_id, sender_id) where read_at is null;

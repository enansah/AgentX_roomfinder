-- Files people upload (room photos, tenancy agreements). A room only accepts files its landlord uploaded.
create table uploads (
  id          bigserial primary key,
  user_id     bigint not null references users (id) on delete cascade,
  kind        text not null check (kind in ('photo', 'agreement')),
  url         text not null,
  mime        text not null,
  bytes       integer not null,
  created_at  timestamptz not null default now()
);
create index uploads_user_idx on uploads (user_id);

-- room photos remember which upload they came from
alter table room_photos add column upload_id bigint references uploads (id) on delete set null;

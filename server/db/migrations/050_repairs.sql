-- Repair requests from landlord tenants: the tenant asks (with up to 3 private photos), the landlord moves it along
-- Sent → Seen → In progress → Fixed, and the tenant confirms it is fixed or reopens it. Either side adds notes.

-- repair photos are private files, like payment slips
alter table uploads drop constraint uploads_kind_check;
alter table uploads add constraint uploads_kind_check check (kind in ('photo', 'agreement', 'idcard', 'face', 'slip', 'voice', 'repair'));

create table if not exists repair_requests (
  id           bigserial primary key,
  tenant_id    bigint not null references tenants (id) on delete cascade,
  landlord_id  bigint not null references users (id) on delete cascade,
  author_id    bigint references users (id) on delete set null,            -- the tenant's account that asked
  category     text not null check (category in ('water', 'power', 'plumbing', 'doors', 'roof', 'pests', 'other')),
  body         text not null check (char_length(body) between 1 and 600),
  urgent       boolean not null default false,
  photos       bigint[] not null default '{}',                              -- uploads (kind 'repair'), at most 3
  status       text not null default 'sent' check (status in ('sent', 'seen', 'doing', 'fixed', 'closed', 'cancelled')),
  reopened     int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  seen_at      timestamptz,
  fixed_at     timestamptz,
  closed_at    timestamptz
);
create index if not exists repair_requests_landlord on repair_requests (landlord_id, status, created_at desc);
create index if not exists repair_requests_tenant on repair_requests (tenant_id, created_at desc);

-- the request's story: notes from either side, and each change of status
create table if not exists repair_notes (
  id          bigserial primary key,
  repair_id   bigint not null references repair_requests (id) on delete cascade,
  by_landlord boolean not null,
  status      text,                                                         -- the status it moved to, if it moved
  body        text check (body is null or char_length(body) <= 500),
  created_at  timestamptz not null default now()
);
create index if not exists repair_notes_repair on repair_notes (repair_id, created_at);

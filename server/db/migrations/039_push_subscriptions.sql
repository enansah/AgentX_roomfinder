-- phone alerts (web push): each phone or browser that turned alerts on, and whose it is.
-- kind says which table owner_id points at: an app account (users), a hostel student, a staff member or a marketer.
-- endpoint is the address the phone's push service gave; p256dh and auth are its keys for the message.
create table if not exists push_subscriptions (
  id          bigserial primary key,
  kind        text not null check (kind in ('user', 'student', 'staff', 'marketer')),
  owner_id    bigint not null,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz
);
create index if not exists push_subscriptions_owner_idx on push_subscriptions (kind, owner_id);

-- Boosts: a room shows near the top of searches (with a "Top" label) until boosted_until
alter table rooms add column boosted_until timestamptz;
alter table payments drop constraint payments_purpose_check;
alter table payments add constraint payments_purpose_check check (purpose in ('plan', 'sms', 'boost'));
alter table payments add column room_id bigint references rooms (id) on delete set null; -- the room a boost is for

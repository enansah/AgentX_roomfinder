-- Staff site part 2: checking reports and hiding rooms

-- a report is open (new), checking (a staff member opened Reports) or done
alter table reports drop constraint if exists reports_status_check;
alter table reports add constraint reports_status_check check (status in ('open', 'checking', 'done'));
-- what the staff decided: the room was hidden, or it looks fine
alter table reports add column if not exists outcome text check (outcome in ('hidden', 'fine'));
alter table reports add column if not exists done_by bigint references staff (id) on delete set null;
alter table reports add column if not exists done_at timestamptz;
create index if not exists reports_status_idx on reports (status);
create index if not exists reports_room_idx on reports (room_id);

-- a room hidden by the staff after a report: off the map and search until the staff put it back
alter table rooms add column if not exists hidden_at timestamptz;
alter table rooms add column if not exists hidden_by bigint references staff (id) on delete set null;
alter table rooms add column if not exists hidden_reason text;

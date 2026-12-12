-- A porter or other staff can list a hostel for its owner. It waits until the owner approves it from an SMS link.
alter table hostels add column if not exists pending boolean not null default false;
alter table hostels add column if not exists owner_name text;
alter table hostels add column if not exists owner_phone text;
alter table hostels add column if not exists listed_by bigint references users (id) on delete set null;
alter table hostels add column if not exists approve_token text unique;
alter table hostels add column if not exists approve_exp timestamptz;
alter table hostels add column if not exists approve_sent_at timestamptz;
alter table hostels add column if not exists approved_at timestamptz;

-- an owner finds the hostels waiting for them by their number
create index if not exists hostels_owner_phone_pending on hostels (owner_phone) where pending;

-- how many times a hostel's manager said "Not now" to setting up automatic payment on Overview
alter table hostels add column if not exists card_ask integer not null default 0;

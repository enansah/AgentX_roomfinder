-- Which side a signed-in device has entered the code for: 'homes' (landlord/tenant) and/or 'hostels' (manager/porter).
-- Devices already signed in keep both, so nobody is signed out by this change.
alter table sessions add column if not exists sides text[] not null default '{homes,hostels}';
alter table sessions alter column sides set default '{}';

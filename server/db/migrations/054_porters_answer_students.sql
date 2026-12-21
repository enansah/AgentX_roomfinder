-- Porters answer students' messages and calls (the manager only while no porter does):
-- Messages and calls is on for porters unless the manager turns it off
alter table hostel_staff alter column can_chat set default true;
update hostel_staff set can_chat = true where role = 'porter';

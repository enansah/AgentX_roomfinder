-- one-off: remove phone alert sign-ups left behind by accounts deleted before alerts were removed with them
delete from push_subscriptions p where p.kind = 'user' and not exists (select 1 from users u where u.id = p.owner_id);
delete from push_subscriptions p where p.kind = 'student' and not exists (select 1 from hostel_students s where s.id = p.owner_id);
delete from push_subscriptions p where p.kind = 'staff' and exists (select 1 from staff s where s.id = p.owner_id and s.deleted_at is not null);

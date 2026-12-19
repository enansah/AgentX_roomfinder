-- Payment notices (landlord's rent reminders):
-- users.notice_sms: the tenant gets a landlord's reminder by SMS (on unless they turn it off in Account > Notifications)
-- tenants.reminded_at / reminded_due: the landlord's last reminder, shown as a banner on the tenant's My rent page
alter table users add column if not exists notice_sms boolean not null default true;
alter table tenants add column if not exists reminded_at timestamptz;
alter table tenants add column if not exists reminded_due date;

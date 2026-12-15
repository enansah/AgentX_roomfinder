-- "Delete for good" for removed staff: their details are wiped but the row stays, so the activity log and history keep working
alter table staff add column if not exists deleted_at timestamptz;

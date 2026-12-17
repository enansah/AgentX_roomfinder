-- Landlord ID checks reviewed by AGENTX staff: after the Ghana Card and the selfie, the landlord waits for a reviewer.
-- id_status: pending (waiting), approved, rejected (with id_reason, they can send it again). Empty: never sent.
alter table users
  add column if not exists id_status text check (id_status in ('pending', 'approved', 'rejected')),
  add column if not exists id_sent_at timestamptz,
  add column if not exists id_reviewed_at timestamptz,
  add column if not exists id_reviewed_by bigint references staff (id) on delete set null,
  add column if not exists id_reason text,
  add column if not exists id_files_gone_at timestamptz; -- the card photo and selfie were deleted (30 days after approval, or on rejection)
create index if not exists users_id_pending_idx on users (id_sent_at) where id_status = 'pending';

-- landlords already verified count as approved
update users set id_status = 'approved' where verified and id_status is null;

-- which Support members may review them (managers always can; the second manager through perms.ids)
alter table staff add column if not exists id_checks boolean not null default false;

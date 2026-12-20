-- Duplicate photo checks: a small fingerprint (perceptual hash) of each photo, so the staff can spot the same photo
-- on listings of two different accounts (a common scam: copying another landlord's pictures). Nothing is blocked.
-- phash: 16 hex characters. phash_src: who made it, 'cld' (Cloudinary, on the live site) or 'web' (the phone, while
-- developing). Only fingerprints made the same way are compared.
alter table uploads add column if not exists phash text check (phash ~ '^[0-9a-f]{16}$');
alter table uploads add column if not exists phash_src text check (phash_src in ('cld', 'web'));
-- when this photo was last compared with the others (null: not yet)
alter table uploads add column if not exists dupe_checked_at timestamptz;

-- a pair of matching photos on listings of different accounts: a is the newer upload (the likely copy), b the older one
create table if not exists photo_dupes (
  id         bigserial primary key,
  a_upload   bigint not null references uploads (id) on delete cascade,
  b_upload   bigint not null references uploads (id) on delete cascade,
  dist       int not null,                     -- how many of the 64 bits differ (0 = the same photo)
  status     text not null default 'open' check (status in ('open', 'fine', 'hidden')),
  done_by    bigint references staff (id) on delete set null,
  done_at    timestamptz,
  created_at timestamptz not null default now(),
  unique (a_upload, b_upload)
);
create index if not exists photo_dupes_open on photo_dupes (created_at desc) where status = 'open';

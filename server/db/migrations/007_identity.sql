-- Ghana Card and face check. Their photos are private: they are kept apart from room photos and never served to the web.
alter table uploads drop constraint uploads_kind_check;
alter table uploads add constraint uploads_kind_check check (kind in ('photo', 'agreement', 'idcard', 'face'));

alter table users
  add column card_number    text unique,
  add column card_upload_id bigint references uploads (id) on delete set null,
  add column face_upload_id bigint references uploads (id) on delete set null,
  add column verified_at    timestamptz;

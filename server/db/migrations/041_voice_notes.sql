-- Voice notes in chats: room chats (renter and landlord), help chats (people and the team) and Team chat.
-- The recording is a private file kept in uploads (kind 'voice', no owner, so deleting a person never strands it);
-- it is deleted 90 days after it was sent, and the message then shows that the voice note expired.
alter table uploads drop constraint uploads_kind_check;
alter table uploads add constraint uploads_kind_check check (kind in ('photo', 'agreement', 'idcard', 'face', 'slip', 'voice'));
create index if not exists uploads_voice_idx on uploads (created_at) where kind = 'voice';

alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check check (kind in ('text', 'call', 'voice'));

-- voice_id: the recording (empty once it expired); voice_secs: its length
alter table messages add column if not exists voice_id bigint references uploads (id) on delete set null;
alter table messages add column if not exists voice_secs int;
alter table support_messages add column if not exists voice_id bigint references uploads (id) on delete set null;
alter table support_messages add column if not exists voice_secs int;
alter table team_messages add column if not exists voice_id bigint references uploads (id) on delete set null;
alter table team_messages add column if not exists voice_secs int;

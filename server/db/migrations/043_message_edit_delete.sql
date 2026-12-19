-- Edit and delete messages: in room chats (messages), help chats (support_messages) and Team chat (team_messages).
-- edited_at: when the sender last changed the words; deleted_at: deleted for everyone (the words and any voice note are removed).
alter table messages add column if not exists edited_at timestamptz;
alter table messages add column if not exists deleted_at timestamptz;
alter table support_messages add column if not exists edited_at timestamptz;
alter table support_messages add column if not exists deleted_at timestamptz;
alter table team_messages add column if not exists edited_at timestamptz;
alter table team_messages add column if not exists deleted_at timestamptz;

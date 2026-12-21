-- Hostel guest chats: students and hostel staff can edit (15 minutes) and delete their own messages, like room chats
alter table hostel_chat_msgs add column if not exists edited_at timestamptz;
alter table hostel_chat_msgs add column if not exists deleted_at timestamptz;

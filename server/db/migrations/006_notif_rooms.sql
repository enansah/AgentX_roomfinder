-- Notifications: alert when a room is listed in an area the user saved
alter table users
  add column notif_rooms boolean not null default true;

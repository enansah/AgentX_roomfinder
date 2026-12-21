-- Other ways for a marketer to sign in on the Partners site, added by the marketer:
-- an email (confirmed with a code) and a linked Google account. The MoMo number always stays.
alter table marketers add column if not exists email text;
alter table marketers add column if not exists google_id text;
create unique index if not exists marketers_email_key on marketers (lower(email));
create unique index if not exists marketers_google_key on marketers (google_id);

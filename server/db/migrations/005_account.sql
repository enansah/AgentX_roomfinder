-- Account page: where rent is paid to, and which alerts the user wants
alter table users
  add column payout_kind    text check (payout_kind in ('momo', 'bank')), -- empty until set up
  add column payout_network text check (payout_network in ('mtn', 'telecel', 'at')),
  add column payout_bank    text,
  add column payout_number  text,        -- MoMo number or bank account number
  add column payout_name    text,        -- name on the account, once the payment provider checks it
  add column notif_rent     boolean not null default true,
  add column notif_sms      boolean not null default false;

-- codes can also confirm a new phone number
alter table login_codes drop constraint login_codes_purpose_check;
alter table login_codes add constraint login_codes_purpose_check check (purpose in ('signin', 'signup', 'phone'));

-- Partners site: marketers sign in with their MoMo number and an SMS code, apart from app and staff accounts
alter table marketers add column if not exists terms_at timestamptz;   -- agreed to the marketer terms (first sign-in)

create table if not exists marketer_sessions (
  token_hash   text primary key,
  marketer_id  bigint not null references marketers (id) on delete cascade,
  expires_at   timestamptz not null,
  created_at   timestamptz not null default now()
);
create index if not exists marketer_sessions_mk_idx on marketer_sessions (marketer_id);

-- sign-in codes for the Partners site
alter table login_codes drop constraint login_codes_purpose_check;
alter table login_codes add constraint login_codes_purpose_check check (purpose in ('signin', 'signup', 'phone', 'book', 'join', 'student', 'staff', 'partner'));

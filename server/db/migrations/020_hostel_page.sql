-- AGENTX Hostels, part 5: each hostel's public page (/h/<slug>) and bed requests sent from it.

-- the page address, made from the hostel's name; a number is added when two hostels share a name
alter table hostels add column if not exists slug text;
update hostels h set slug = s.base || case when s.n > 1 then '-' || s.n else '' end
  from (
    select id, base, row_number() over (partition by base order by id) as n
      from (select id, coalesce(nullif(trim(both '-' from lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g'))), ''), 'hostel') as base from hostels) b
  ) s
 where s.id = h.id and h.slug is null;
create unique index if not exists hostels_slug on hostels (slug);

-- a student asking for a bed from the page; one open request per number per hostel
create table if not exists hostel_requests (
  id bigserial primary key,
  hostel_id bigint not null references hostels(id) on delete cascade,
  name text not null,
  phone text not null,
  beds int not null,                                  -- the room type: how many in a room
  created_at timestamptz not null default now()
);
create unique index if not exists hostel_requests_phone on hostel_requests (hostel_id, phone);

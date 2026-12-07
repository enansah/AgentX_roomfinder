-- Find a room: nearby places for each room, and an index for the public map
-- near: closest hospital, school, trotro station and market, e.g.
--   {"hospital": {"name": "Korle Bu Teaching Hospital", "km": 13.8}, "school": null, ...}
-- null means not looked up yet; a null place means none within 15 km.
alter table rooms add column near jsonb;
create index rooms_live_idx on rooms (region) where removed_at is null;

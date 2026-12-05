# AGENTX: Your Tailored Rent

Find rooms to rent anywhere in Ghana (all 16 regions), straight from landlords. No agents.
Built from the AGENTX Vision Document v4.

## Run it

AGENTX is built with the PERN stack: PostgreSQL, Express (`server/`), React (`client/`) and Node.

1. Install [Node.js](https://nodejs.org) and [PostgreSQL](https://www.postgresql.org/download/windows/).
2. Create a database called `agentx`.
3. Copy `server/.env.example` to `server/.env` and put in your Postgres password.
4. Run:

```
npm install
npm run migrate
npm run dev
```

The app opens on http://localhost:5173 and the server runs on http://localhost:5000.

The finished design prototype is in `doc/prototype-screens`. The old early prototype is in `legacy/`, and everything below describes it.

## Screens (early prototype in legacy/)

This is a **prototype of the complete app**: every feature in the vision document can be clicked through. Parts that need a server are pretend for now and say "Prototype" on screen.

The bottom bar on phones (or the top bar on big screens) has five tabs:

- **Explore:** map and list of rooms, with search, region and town, budget, and a Filters sheet.
- **Saved:** rooms you tapped the heart on.
- **List a room:** the landlord portal. It shows your rooms, and has a 5-step form: Location → Room → Facilities → Photos → Check.
- **Rent help:** Rent Control Department, the Rent Fund, and safety tips.
- **Account:** sign up (phone, code, Ghana Card, face check), your details, and Admin: review reports.

The yellow sparkle button next to search opens **Describe your room** (AI search).

## From the vision document

| Vision document | Where it is |
|---|---|
| Location and budget (per month or per year) | Search, Region/Town chips, Budget in Filters |
| Room size, agreement length, water, meter, landlord on premises, washroom, kitchen | Filters sheet, room page, landlord form |
| Photos of room, kitchen, washroom | Room page gallery; landlord uploads up to 4 (made smaller to save data) |
| Tenancy agreement copy | Room page → "Tenancy agreement"; landlord uploads a photo or PDF |
| Nearness to hospitals, schools, transport | Room page → "What's nearby", landmark icons on the map |
| Road access | Landlord form and room page |
| Aerial view | Satellite map style |
| Rooms available, rent, duration | Landlord form and room page |
| In-app calling | "Call landlord" opens the AGENTX call screen (prototype) |
| Report fraud | "Report this listing" on the room page; Account → Admin to hide or keep reported rooms (prototype) |
| Ghana Card + face check for everyone | Sign-up in the Account tab; asked for before calling, listing or reporting (prototype) |
| AI search in plain words | Sparkle button → "Describe your room" (prototype: word rules on the phone) |
| Verified GPS address | Required in the landlord form, with a format check |
| Rent Control Department and Rent Fund | Rent help tab |

## Not done yet

- **Rent Control details:** add the real phone number, website and Rent Fund rules in `src/data/rentControl.js`. Until then their buttons show "not added yet".
- **Prototype parts that need a server:**
  - Shared listings, photos and reports. Today they are kept only on that phone (IndexedDB).
  - Sign-up. No SMS is sent (any 6 digits work), and the Ghana Card and face are not really checked. That needs an ID-check service.
  - Calls. No real call is made; it needs a calling service. "Phone call" still uses the SIM for rooms that have a number.
  - AI search uses simple word rules (`src/lib/smartSearch.js`). Swap `parseRequest()` for a real AI model.
  - Admin review only sees reports from the same phone, and has no admin login.
- Sample listings and their drawn photos and agreement are placeholders (`src/data/listings.js`).
- Map tiles: OpenStreetMap's free tile server and Esri satellite are fine for testing. Check their terms or use a paid tile provider before launch. Landmark positions are approximate.

## Design system

All colours, spacing, corner rounding, shadows and text sizes are tokens at the top of `src/styles.css`. Change them there to restyle the whole app.
Shared parts live in `src/components/ui.jsx` (Icon, Segmented choice, Field, Modal, EmptyState). All icons are in `src/lib/icons.js`.

## Files

- `src/App.jsx`: screens, tabs and app state
- `src/components/`: MapView, RoomCard (list row and map card), RoomDetail, FilterSheet, LandlordPortal, ReportDialog, Pages (Saved, Rent help), Account (sign-up and account page), CallScreen, SmartSearch, AdminPage, ui
- `src/data/`: regions and landmarks, region borders (geoBoundaries, CC BY 4.0), room options, sample listings, Rent Control details
- `src/lib/`: filters, map maths, photos, storage, icons

## Hostel data test

`scripts/hostel-sources.py` pulls hostels near a campus from OpenStreetMap, Overture Maps and Foursquare (free, open data), merges the duplicates, and writes `data/<campus>/hostels.csv` and `hostels.html` (a map to check by eye). Each hostel has Google Maps links for people to see more. Nothing is copied from Google.

```
pip install duckdb requests
python scripts/hostel-sources.py
python scripts/hostel-sources.py --name ug --lat 5.6506 --lon -0.1962 --km 3 --town Accra
```

Foursquare needs a free Hugging Face token in `HF_TOKEN`; without it that source is skipped.

# AGENTX hand-over (14 Dec 2026)

Where the work stands, for picking it up in a new Claude account.

## Running it
- `npm run dev:phone` in the repo root: server on 5000, app on https://localhost:5173 (phone: https://192.168.100.16:5173).
- The server does not restart by itself: stop and start it after server changes.
- After CSS changes run `npm run dark-css` in the repo root.
- Staff site: https://staff.localhost:5173 (or /staff). Make the first manager with `npm run staff:manager` in `server/`.

## Done since
- Marketer (Partners) site on its own address, the same way as the staff site. Any address starting with `partners.` shows only the Partners site (dev: https://partners.localhost:5173). `/partners` on the main address still works, and sends people to `VITE_PARTNERS_URL` once that is set.

## Next up
1. Staff profile: let staff change their work email (needed if the manager starts on a Gmail and moves to manager@agentxrent.com).
2. Project Gmail as the help address (`SUPPORT_EMAIL` in `client/src/pages/help/HelpSheets.jsx`), and email sending (`server/src/lib/email.js`).

## Decisions
- Domain: leaning to agentxrent.com (fallbacks: getagentx.com, agentxgh.com, agentx.app); agentx.com.gh later once the business is registered.
- One server for the main app and the staff address.
- Email: Gmail for testing only; live uses the own domain with Resend/Brevo for sending and Zoho for the inbox.
- Staff, marketer and hostel manager pages are hidden from search engines.

## Before going live
See the deploy list: map servers, TURN relay, email provider, Paystack transfers, `CLIENT_URL` / `STAFF_URL` / `VITE_STAFF_URL` / `PARTNERS_URL` / `VITE_PARTNERS_URL` / `VITE_SITE_URL`, the `staff` and `partners` DNS lines, and a robots.txt with `Disallow: /` on the staff and partners addresses.

## Working rules
- The owner runs git; give commands, no AI credit lines in commits.
- Phone, tablet and PC are all tested, in light and dark.
- Plain short writing; one short comment per code block.
- `server/.env` is not in git: copy it by hand.

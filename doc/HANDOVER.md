# AGENTX hand-over (14 Dec 2026)

Where the work stands, for picking it up in a new Claude account.

## Running it
- `npm run dev:phone` in the repo root: server on 5000, app on https://localhost:5173 (phone: https://192.168.100.16:5173).
- The server does not restart by itself: stop and start it after server changes.
- After CSS changes run `npm run dark-css` in the repo root.
- Staff site: https://staff.localhost:5173 (or /staff). Make the first manager with `npm run staff:manager` in `server/`.

## Done since
- Marketer (Partners) site on its own address, the same way as the staff site. Any address starting with `partners.` shows only the Partners site (dev: https://partners.localhost:5173). `/partners` on the main address still works, and sends people to `VITE_PARTNERS_URL` once that is set.
- Staff can change their work email in Profile (Change beside Work email): new email and password, then a code to their phone. Both addresses get a notice.
- Email sending and the help address. Emails go out over SMTP once `SMTP_HOST`, `SMTP_USER` and `SMTP_PASS` are in `server/.env` (Gmail app password while testing; Resend or Brevo live). Without them they print in the server terminal. The help address comes from `VITE_SUPPORT_EMAIL` in `client/.env`, and `SUPPORT_EMAIL` in `server/.env` is the reply-to. See `server/.env.example`.

## Next up
Nothing waiting. Next is the "Before going live" list.

## Decisions
- Domain: myagentxrent.com (bought on Namecheap). Staff site on staff.myagentxrent.com, Partners on partners.myagentxrent.com. agentx.com.gh later once the business is registered.
- One server for the main app and the staff address.
- Email: Gmail for testing only. The inbox is Zoho Mail Free on the domain (support@myagentxrent.com, later manager@myagentxrent.com). The app sends through Resend or Brevo, using the same SMTP settings.
- Staff, marketer and hostel manager pages are hidden from search engines.

## Before going live
See the deploy list: map servers, TURN relay, email provider, Paystack transfers, `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` / `SUPPORT_EMAIL` (server) and `VITE_SUPPORT_EMAIL` (client) for the live email provider and help address, `CLIENT_URL` / `STAFF_URL` / `VITE_STAFF_URL` / `PARTNERS_URL` / `VITE_PARTNERS_URL` / `VITE_SITE_URL`, DNS on Namecheap (`staff` and `partners` records pointing to the app host; Zoho's MX, SPF and DKIM; when sending is switched on, the Resend or Brevo SPF include and DKIM; and a DMARC record), and a robots.txt with `Disallow: /` on the staff and partners addresses.

## Working rules
- The owner runs git; give commands, no AI credit lines in commits.
- Phone, tablet and PC are all tested, in light and dark.
- Plain short writing; one short comment per code block.
- `server/.env` and `client/.env` are not in git: copy them by hand (`server/.env.example` lists the server settings).

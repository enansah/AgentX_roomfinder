# AGENTX project check — 21 Dec 2026

A full check of the app on the local copy: code, server, and every page.

## What was checked

| Check | Result |
|---|---|
| Lint | Passes (3 old unused-variable warnings, kept on purpose) |
| Tests | 78 of 78 pass |
| Build | Works |
| Every server route, signed out, with bad input (566 calls) | No server errors. Every private route says "sign in first". |
| Every read-only route, signed in as landlord, tenant, hostel manager, student, staff and marketer | No server errors |
| Every page opened as each of those accounts (about 60 pages) | All load; none crash |
| Pages for things that don't exist (room, tenant, chat, hostel) | Show a clear "not found" message |
| Database queries | Safe: no user text is put into SQL |
| Server speed (local) | Most answers in under 20 ms |
| Live site | Compressed by Cloudflare; security headers are set |
| Package security | Server: clean. Client: one warning (`ws` inside the socket client) |

## Problems found

1. **No "page not found" screen.** A wrong address (e.g. `/nowhere`) shows a blank white page.
2. **No crash screen.** If a page breaks while drawing, the whole screen goes white with no way back. Add one "Something went wrong — Reload" screen around the pages. It can report the error to Sentry, which is already set up.
3. **Students' chats page skips the Hostels code step.** `/hostel/messages` opens on a phone that hasn't entered the Hostels sign-in code; the dashboard asks for it. Small fix: use the same check as the dashboard.
4. **The security rules only report, they don't block.** The live site's Content-Security-Policy is "Report-Only". Once the reports at `/api/csp-report` look clean for a while, switch it to enforced.
5. **Package warning.** Run `npm audit fix` in `client` (the `ws` package inside socket.io-client). Low real risk, since browsers use their own WebSocket.

## Suggestions to make it better

### Speed as the app grows
- **Load hostel pins by map area.** Find a hostel sends all 578 grey pins at once (54 KB). Fine now, but it grows with every town added. Send only the pins inside the part of the map on screen.
- **Add database indexes.** 62 linked columns have no index. Most tables are small, so nothing is slow yet. These are used most and should get one first: `messages.sender_id`, `payments.tenant_id`, `payments.student_id`, `payments.room_id`, `hostel_payments.hostel_id`, `room_requests.room_id`, `room_requests.user_id`, `tenants.user_id`, `reviews.room_id`, `hostel_chats.guest_id`.
- **Make the hostel dashboard smaller.** It is the biggest page (120 KB), after the shared React and map code. Load rarely used parts (fees reports, rules, photos) only when opened.

### Safety and trust
- **Hidden numbers in room chats too.** Hostel guest chat hides phone and account numbers; room chats don't. Using the same rule there protects renters from payment scams.
- **Database backups.** Check that the live database has daily backups turned on, and try restoring one once.
- **Uptime alerts.** `/api/health/full` is ready for an uptime checker (e.g. UptimeRobot); point one at it so you hear when the site is down.

### Things still waiting for go-live (from the deploy list)
- Partners subdomain DNS, TURN relay for calls, the email provider, and the Help page placeholders.
- A real voice call between two phones has not been tested; the test browser has no microphone.

## How it was tested
- Short test sign-ins were made in the local database for one account of each kind, then deleted.
- Only read-only requests were used signed in, so no data was changed.
- The test browser was reset afterwards.

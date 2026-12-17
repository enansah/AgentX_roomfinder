# Putting AGENTX live on Render

AGENTX runs on Render as **one web service** and **one Postgres database**:

- **Web service `agentx`.** The Express server runs the API (`/api`), the live socket for chat and calls (`/socket.io`) and uploaded files (`/uploads`). It also serves the built React app for every other address.
- **Addresses.** The main site, `staff.` and `partners.` all point at the same service. The app picks the right site from the address.
- **Database `agentx-db`.** Render's Postgres, linked to the service through `DATABASE_URL`.

The setup is in `render.yaml` at the root of the repo (a Render "Blueprint").

---

## 1. Before you start

- [ ] The code you want live is pushed to GitHub on `main`. Render deploys from `main`, which you can change in `render.yaml`.
- [ ] You have a Render account. Sign up with GitHub so Render can see the repo.
- [ ] You have the keys listed in section 4 to hand.

## 2. Create the service and database from the Blueprint

1. On Render, choose **New → Blueprint**.
2. Pick the AGENTX GitHub repo. Render reads `render.yaml` and shows two things to create: the web service `agentx` and the database `agentx-db`.
3. Render asks for every value marked `sync: false`. Fill them in from section 4. You can leave optional ones empty and add them later under **agentx → Environment**.
4. Click **Apply**. Render will:
   - create the database;
   - build the app with `npm ci --include=dev && npm run build`;
   - run the database updates with `npm run migrate -w server`. This runs before every deploy, so new files in `server/db/migrations` are applied automatically.
   - start the server with `npm run start -w server`;
   - check `/api/health` until it answers.
5. Open the `https://agentx.onrender.com` address Render gives you. The app should load. `/api/health` should show `"db": true`.

### Plans

**render.yaml is set for the free trial now:** web service `plan: free`, database `plan: free`, no `preDeployCommand`, and the start command runs the database updates first (`npm run migrate -w server && npm run start -w server`). On the free trial:

- the server sleeps after 15 minutes with no visitors; the next visit waits 30–60 s;
- **the free database is deleted after 30 days**, so move to paid before then if you want to keep the data;
- uploaded photos, logos and ID pictures vanish on every deploy, restart and sleep. That's fine for testing only (see section 7).

**To go paid later,** in `render.yaml`: set the web service to `plan: starter` and the database to `plan: basic-256mb`, put back `preDeployCommand: npm run migrate -w server`, and change `startCommand` to `npm run start -w server`. Push, and Render applies it. You can also change the plans on Render's dashboard.

The paid plans compared:

| What | Plan in render.yaml | Why |
|---|---|---|
| Web service | `starter` (paid) | It stays awake. The free plan sleeps after 15 minutes with no visitors, and the next visit then waits 30–60 s. The free plan also can't run the database update before each deploy. |
| Database | `basic-256mb` (paid) | Render deletes free databases after 30 days. |

Move to the paid plans before real users arrive.

## 3. After the first deploy

These need Render's **Shell** tab (agentx → Shell), which the paid plan has:

> On the free trial there is no Shell tab. Run these from your PC instead, with `DATABASE_URL` set to the database's **External Database URL** (agentx-db → Connect), for example in PowerShell: `$env:DATABASE_URL='…'; npm run staff:manager -w server`. Paste that address yourself; it holds the database password. render.yaml blocks outside connections to the database (`ipAllowList: []`), so first add your PC's address under **agentx-db → Networking**, and remove it again when you're done.

- **Make the first staff manager:** `npm run staff:manager -w server`. It asks for the details, and the password is not shown or saved anywhere else.
- **Load the hostels that aren't on AGENTX yet** (from `data/`): `npm run load-places -w server`.
- **Optional, fill "What's nearby" for old rooms:** `npm run fill-near -w server`.

## 4. Environment variables

Set these on Render under **agentx → Environment**. Names only are listed here, so never put the values in the repo. ★ marks the ones the live site needs.

| Name | What it is | Where the value comes from |
|---|---|---|
| `NODE_ENV` | `production`, already set by render.yaml | Live mode: secure cookies, real SMS, and the server serves the app. |
| `NODE_VERSION` | `24`, already set by render.yaml | The Node version Render uses. |
| `DATABASE_URL` | Database address, already linked by render.yaml | Render fills it in from `agentx-db`. |
| ★ `CLIENT_URL` | The main address | `https://myagentxrent.com` (use the `onrender.com` address until the domain is set up). |
| ★ `STAFF_URL` | The staff site | `https://staff.myagentxrent.com` |
| ★ `PARTNERS_URL` | The partners site | `https://partners.myagentxrent.com` |
| ★ `VITE_SITE_URL`, `VITE_STAFF_URL`, `VITE_PARTNERS_URL` | The same three addresses, for the app itself | Same values as `CLIENT_URL`, `STAFF_URL` and `PARTNERS_URL`. **Set them before the first deploy**: the app is built with them, so a change only shows after the next deploy (agentx → Manual Deploy). Not secret. |
| ★ `VITE_SUPPORT_EMAIL` | The help email shown in the app | Your support inbox. Set it before the build too. |
| ★ `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Sending email | Your email provider (Brevo, Resend or similar). Empty means emails only print in the logs. |
| ★ `MAIL_FROM` | Sender of the emails | For example `AGENTX <no-reply@myagentxrent.com>` |
| `SUPPORT_EMAIL` | Where help emails go | Your support inbox. |
| ★ `SMS_PROVIDER` | `arkesel` | — |
| ★ `SMS_API_KEY` | Arkesel API key | Arkesel dashboard. |
| ★ `SMS_SENDER` | Approved sender ID, 11 characters at most | Arkesel, after approval. |
| `SMS_SANDBOX` | Leave empty on the live site | `true` sends free test texts that never reach phones. |
| `SMS_LIVE` | Not needed on Render | Real texts already go out because `NODE_ENV=production`. It's only for sending real texts while developing. |
| ★ `PAYSTACK_SECRET_KEY` | Paystack secret key (`sk_live_…`, or `sk_test_…` while testing) | Paystack → Settings → API Keys & Webhooks. |
| `PAY_EMAIL_DOMAIN` | Domain for the payment emails Paystack needs | For example `myagentxrent.com` |
| `GEOCODE_UA`, `OSRM_URL`, `OVERPASS_URL` | Maps and routes | Optional. The public servers are used when empty. |
| ★ `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Phone alerts | Make them once with `npx web-push generate-vapid-keys` on your PC. Use the **same** pair everywhere, so phones that turned alerts on keep getting them. Keep the private key secret. |
| `VAPID_SUBJECT` | Contact for phone alerts | `mailto:support@myagentxrent.com` |
| `AI_PROVIDERS` | Order the AI search tries its providers in | Default: `groq,gemini,cerebras,openrouter,anthropic` |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` | AI search keys | Each provider's dashboard. One is enough, and any that have a key are tried in order. Empty means the AI search falls back to plain search. |
| `GROQ_MODEL`, `GEMINI_MODEL`, `OPENROUTER_MODEL` | Optional: a different AI model | Leave empty. Only set one if a provider withdraws its model (the logs then show `did not answer (status 404)`); use a name from that provider's model list. |

**Anything starting with `VITE_` ends up in the website's code, where anyone can read it.** Never put a key or password in a `VITE_` value. The VAPID and AI keys belong only in the server values above; the app asks the server for what it needs.

**Do not set `API_PORT` or `PORT` on Render.** Render sets `PORT` itself.

After changing a value, Render restarts the service by itself.

## 5. Your domain (myagentxrent.com on Namecheap)

1. On Render: **agentx → Settings → Custom Domains → Add**. Add all four:
   - `myagentxrent.com`
   - `www.myagentxrent.com`
   - `staff.myagentxrent.com`
   - `partners.myagentxrent.com`
2. On Namecheap: **Domain List → myagentxrent.com → Manage → Advanced DNS**.
   - Remove the default parking records: the `CNAME www` to parkingpage and the `URL Redirect @`.
   - Add these records:

| Type | Host | Value |
|---|---|---|
| A Record | `@` | `216.24.57.1` (Render's address for main domains; use the exact value Render shows on its Custom Domains page) |
| CNAME Record | `www` | `agentx.onrender.com.` |
| CNAME Record | `staff` | `agentx.onrender.com.` |
| CNAME Record | `partners` | `agentx.onrender.com.` |

   Use your service's real `onrender.com` name if it isn't `agentx`.

3. Wait for Render to show each domain as **Verified**. It then sets up HTTPS for each one by itself. That can take from a few minutes to a few hours.
4. Then set `CLIENT_URL`, `STAFF_URL` and `PARTNERS_URL` to the `https://` addresses above.
5. Email records (MX, SPF, DKIM) for your email provider are separate. Keep any that are already there.

## 6. Paystack webhook

In **Paystack → Settings → API Keys & Webhooks**, set the **Webhook URL** to:

```
https://myagentxrent.com/api/payments/webhook
```

Until the domain works, use `https://agentx.onrender.com/api/payments/webhook`. Payments are confirmed through this address, so set it again after switching from test keys to live keys.

## 7. Uploaded photos and files: read before real users

Uploads are saved on the server's own disk:

- `server/uploads/`: room photos, hostel logos, profile photos and agreements, served at `/uploads/…`;
- `server/private/`: ID cards and face photos for landlord checks, never served publicly.

**Render wipes this disk on every deploy and restart.** The database keeps the file addresses, but the files themselves are gone. Photos and logos then show as broken, and saved ID checks lose their pictures.

Options, from quickest to best long term:

1. **Render persistent disk.** About US$0.25 per GB a month on the paid plan, with no new service.
   - It mounts one folder, so `uploads` and `private` would move under one folder. That's a small code change.
   - The service can't do zero-downtime deploys or run more than one copy while a disk is attached.
2. **Cloudinary.** It has a free tier and is made for photos, with resizing and fast delivery. Private ID files would use its "authenticated" delivery.
3. **S3-style storage, for example Cloudflare R2 or Backblaze B2.** It's cheap with no download fees, and private files use short-lived signed links. It's the most work, but it scales best.

Nothing has been changed for this yet. Choose an option before inviting real landlords and students.

## 8. Good to know

- **One server for now.** The live socket (chat and calls) assumes a single copy of the server. More than one copy would need the socket.io Redis adapter.
- **Background jobs** (plan reminders and fees) run inside the same server, with their queue in the database. Nothing extra to set up.
- **Logs:** agentx → Logs.
- **Rolling back:** agentx → Events → pick an older deploy → Rollback.
- **Checking a production build on your PC:**
  1. Run `npm run build`.
  2. From `server`, run `NODE_ENV=production PORT=5055 node src/index.js`. It doesn't read `.env`, so add `DATABASE_URL` if you need the database.
  3. Open http://localhost:5055.

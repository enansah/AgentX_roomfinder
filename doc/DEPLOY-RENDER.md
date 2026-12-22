# Putting AGENTX live on Render

AGENTX runs on Render as **one web service**, with its Postgres database on **Neon**:

- **Web service `agentx`.** The Express server runs the API (`/api`), the live socket for chat and calls (`/socket.io`) and uploaded files (`/uploads`). It also serves the built React app for every other address.
- **Addresses.** The main site, `staff.` and `partners.` all point at the same service. The app picks the right site from the address.
- **Database on Neon** (neon.tech), linked to the service through `DATABASE_URL`. Render's own Postgres also works (section 2b).
- **Uploads on Cloudinary** (section 7).

The setup is in `render.yaml` at the root of the repo (a Render "Blueprint").

---

## 1. Before you start

- [ ] The code you want live is pushed to GitHub on `main`. Render deploys from `main`, which you can change in `render.yaml`.
- [ ] You have a Render account. Sign up with GitHub so Render can see the repo.
- [ ] You have a Neon database and its connection string (section 2a).
- [ ] You have the keys listed in section 4 to hand.

## 2. Create the service from the Blueprint

1. On Render, choose **New → Blueprint**.
2. Pick the AGENTX GitHub repo. Render reads `render.yaml` and shows the web service `agentx`.
3. Render asks for every value marked `sync: false`. Paste Neon's connection string as `DATABASE_URL`, and fill in the rest from section 4. You can leave optional ones empty and add them later under **agentx → Environment**.
4. Click **Apply**. Render will:
   - build the app with `npm ci --include=dev && npm run build`;
   - run the database updates with `npm run migrate -w server`, then start the server (`npm run start -w server`). The updates run on every start, so new files in `server/db/migrations` are applied automatically;
   - check `/api/health` until it answers.
5. Open the `https://agentx.onrender.com` address Render gives you. The app should load. `/api/health` should show `"db": true`.

## 2a. The database on Neon (free)

1. Sign up at **neon.tech** (the free plan needs no card).
2. Create a project: name `agentx`, region **AWS Europe Central (Frankfurt)** (the same place as the Render service), and the newest Postgres version Neon offers (your PC runs Postgres 19).
3. Open **Connect** (Connection details). Choose database `neondb` (or create one called `agentx`) and **turn Connection pooling off**, so you copy the **direct** string, the one without `-pooler` in the address. The job queue and the database updates need the direct one.
4. Copy the whole string, for example `postgresql://<user>:<password>@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`. It contains the password: keep it secret, never put it in the repo. Tip: change `sslmode=require` to `sslmode=verify-full` (it works the same, a full certificate check, and stops a security warning in the logs).
5. On Render, paste it as `DATABASE_URL`. The database updates create all the tables on the first start.

**Free plan (roughly; Neon may change it):** 1 GB of storage per project and about 100 compute hours a month. The database sleeps after about 5 minutes with no queries and wakes in about a second.

**Watch out when the server stays awake.** The background job queue (pg-boss: reminders, the payout check every 15 minutes, the hourly plan warnings) asks the database something every few seconds whenever the server is running. So:

- on Render's **free** web plan, the server sleeps when nobody visits, so Neon sleeps too, and the free plan is enough for testing;
- on Render's **paid** web plan (always awake), Neon would never sleep: that's about 180 compute hours a month, more than Neon's free plan, so you'd need Neon's paid plan (about US$19 a month). **Render's own database (`basic-256mb`, about US$6 a month) is then the cheaper choice** (section 2b).

**Copying the data from your PC to Neon (optional, you run it):** in PowerShell, with Postgres's tools from `C:\Program Files\PostgreSQL\19\bin` (paste both addresses yourself, never in a chat):

```powershell
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" --no-owner --no-acl -Fc -f agentx.dump "<your local DATABASE_URL>"
& "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" --no-owner --no-acl -d "<Neon direct connection string>" agentx.dump
```

Do it before the first deploy (on an empty Neon database), then delete `agentx.dump`: it holds everyone's data. If Neon's Postgres is older than 19, the restore can complain about settings it doesn't know; most of those are harmless, but check that the tables and rows arrived.

## 2b. Render's own database instead (the cheaper paid choice)

Add this to the end of `render.yaml`, and change `DATABASE_URL` back to the linked form:

```yaml
databases:
  - name: agentx-db
    databaseName: agentx
    plan: basic-256mb # about US$6 a month; plan: free is deleted after 30 days
    region: frankfurt
    ipAllowList: [] # only Render services can reach it
```

```yaml
      - key: DATABASE_URL
        fromDatabase:
          name: agentx-db
          property: connectionString
```

### Plans

**render.yaml is set for the free trial now:** web service `plan: free`, no `preDeployCommand`, and the start command runs the database updates first (`npm run migrate -w server && npm run start -w server`). On the free trial:

- the server sleeps after 15 minutes with no visitors; the next visit waits 30–60 s;
- Neon's free database stays (it isn't deleted after 30 days like Render's free one);
- set `CLOUDINARY_URL` (section 7) so uploaded photos, logos and ID pictures are kept; without it they vanish on every deploy, restart and sleep.

**To go paid later (the plan: Render server + Render's own database, about US$13 a month):**

1. In `render.yaml`, set the web service to `plan: starter` (about US$7 a month), put back `preDeployCommand: npm run migrate -w server`, and change `startCommand` to `npm run start -w server`.
2. Add Render's database: paste the `databases:` block from section 2b at the end of `render.yaml` (`plan: basic-256mb`, about US$6 a month), but **keep `DATABASE_URL` pointing at Neon for now**. Push. Render creates the empty database `agentx-db`.
3. Copy the data from Neon to it (you run these; paste the addresses yourself, never in a chat). Take Neon's direct string from Neon, and the new database's **External Database URL** from **agentx-db → Connect**; first allow your PC's address under **agentx-db → Networking**:

   ```powershell
   & "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" --no-owner --no-acl -Fc -f agentx.dump "<Neon direct connection string>"
   & "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" --no-owner --no-acl -d "<Render External Database URL>" agentx.dump
   ```

   Do it at a quiet time (nobody using the site), check the tables and rows arrived, then delete `agentx.dump` (it holds everyone's data) and remove your PC's address from Networking again.
4. Point the app at it: change `DATABASE_URL` in `render.yaml` to the `fromDatabase` form from section 2b (or paste the database's **Internal Database URL** under **agentx → Environment**). Push. Render restarts on the new database.
5. Change `DB_SIZE_LIMIT_MB` to `1024` (basic-256mb has 1 GB) or to your new plan's size.
6. Once everything works for a few days, you can delete the Neon project.

The background jobs stay as they are (they keep the database busy all the time, which a flat-price Render database doesn't mind).

The paid plans compared:

| What | Plan | Why |
|---|---|---|
| Web service | `starter` (about US$7 a month) | It stays awake. The free plan sleeps after 15 minutes with no visitors, and the next visit then waits 30–60 s. The free plan also can't run the database update before each deploy. |
| Database | Render `basic-256mb` (about US$6 a month) | Cheaper than Neon's paid plan once the server never sleeps. |

Move to the paid plans before real users arrive.

## 3. After the first deploy

These need Render's **Shell** tab (agentx → Shell), which the paid plan has:

> On the free trial there is no Shell tab. Run these from your PC instead, with `DATABASE_URL` set to Neon's direct connection string, for example in PowerShell: `$env:DATABASE_URL='…'; npm run staff:manager -w server`. Paste that address yourself; it holds the database password. (With Render's own database, use its **External Database URL** and first allow your PC's address under **agentx-db → Networking**.)

- **Make the first staff manager:** `npm run staff:manager -w server`. It asks for the details, and the password is not shown or saved anywhere else.
- **Load the hostels that aren't on AGENTX yet** (from `data/`): `npm run load-places -w server`.
- **Optional, fill "What's nearby" for old rooms:** `npm run fill-near -w server`.

## 4. Environment variables

Set these on Render under **agentx → Environment**. Names only are listed here, so never put the values in the repo. ★ marks the ones the live site needs.

| Name | What it is | Where the value comes from |
|---|---|---|
| `NODE_ENV` | `production`, already set by render.yaml | Live mode: secure cookies, real SMS, and the server serves the app. |
| `CSP_ENFORCE` | Leave empty at first | The security policy (server/src/lib/security.js) lists the only places pages may load from. Empty: it only reports, and anything outside the list shows in the Logs as `[csp report-only] …`, with nothing blocked. After a week or two with no such lines, set it to `1` to make it block. If something then stops loading (a map, photos), empty it again and add the address to the list. |
| `NODE_VERSION` | `24`, already set by render.yaml | The Node version Render uses. |
| `DB_SIZE_LIMIT_MB` | The database's size limit, for the **Database space** card on the managers' Overview | `1024` (Neon free is 1 GB a project; already set by render.yaml). Change it when you change plans to match the new size. The card turns amber at 70% and red at 85%. |
| ★ `DATABASE_URL` | Database address | Neon's **direct** connection string (Connection pooling off), section 2a. Secret: it holds the password. |
| ★ `CLIENT_URL` | The main address | `https://myagentxrent.com` (use the `onrender.com` address until the domain is set up). |
| ★ `STAFF_URL` | The staff site | `https://staff.myagentxrent.com` |
| ★ `PARTNERS_URL` | The partners site | `https://partners.myagentxrent.com` |
| ★ `VITE_SITE_URL`, `VITE_STAFF_URL`, `VITE_PARTNERS_URL` | The same three addresses, for the app itself | Same values as `CLIENT_URL`, `STAFF_URL` and `PARTNERS_URL`. **Set them before the first deploy**: the app is built with them, so a change only shows after the next deploy (agentx → Manual Deploy). Not secret. |
| ★ `VITE_SUPPORT_EMAIL` | The help email shown in the app | Your support inbox. Set it before the build too. |
| `VITE_ARCGIS_KEY` | The satellite map's key (Esri photos) | A free key from developers.arcgis.com (an API key with basemap access). Left empty, the map uses Esri's open address, which is meant for testing: add a key before launch. Set it before the build. Visible in the website's code, so limit the key to your site's address in ArcGIS. |
| `VITE_BIZ_NAME` | The registered business name on About, Contact and the policy pages | As on the ORC certificate. Left empty, the pages say "AGENTX". |
| `VITE_BIZ_REG` | The ORC registration number on About and Contact | Left empty, it isn't shown. |
| `VITE_BIZ_ADDRESS` | The office or postal address on About and Contact | Left empty, it isn't shown. |
| `VITE_BIZ_PHONE` | The phone number on About and Contact | Left empty, it isn't shown. |
| ★ `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Sending email | Your email provider (Brevo, Resend or similar). Empty means emails only print in the logs. Use port `2525` with Brevo: Render's free plan blocks 25, 465 and 587. |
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
| ★ `CLOUDINARY_URL` | Where uploaded photos and ID pictures are kept | Cloudinary console → API environment variable (`cloudinary://…`). Secret. See section 7. |
| ★ `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Phone alerts | Make them once with `npx web-push generate-vapid-keys` on your PC. Use the **same** pair everywhere, so phones that turned alerts on keep getting them. Keep the private key secret. |
| ★ `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN` | Relay for the free internet calls | See section 7a. Without them calls still work on most Wi-Fi but often fail on mobile data. Keep the token secret. |
| `SENTRY_DSN`, `VITE_SENTRY_DSN` | Error tracking (Sentry) | See section 7b. Empty = off. The same DSN works for both. `VITE_SENTRY_DSN` only takes effect after the next deploy. |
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

## 7. Uploaded photos and files: Cloudinary

Render wipes its own disk on every deploy, restart and sleep, so the live site keeps uploads on **Cloudinary**:

- room photos, hostel logos, profile photos, payment slips and agreements are public files there (folder `agentx/uploads`);
- Ghana Card and face photos for landlord checks are **authenticated** files (folder `agentx/private`). Nobody can open them by address: only the server fetches them, and it passes them to staff reviewers who may check IDs. They are deleted from Cloudinary when a check is sent back, 30 days after approval, and when an account is deleted.
- voice notes from chats are **authenticated** files too (folder `agentx/private`, as raw files, so Cloudinary spends no credits processing them). Only people in that chat can play them, through the server. Each one is deleted 90 days after it was sent, and when an account is deleted.

**How it switches:** with `CLOUDINARY_URL` set, new uploads go to Cloudinary. Without it (your PC by default), they stay on the disk in `server/uploads` and `server/private` as before. `STORAGE=local` forces the disk even when `CLOUDINARY_URL` is set. Files already on the disk stay there: nothing is moved.

**Set it up (free):**

1. Sign up at **cloudinary.com** (the free plan needs no card).
2. In the Cloudinary console, open **Settings → API Keys** (or the Dashboard). Copy the **API environment variable**: it looks like `cloudinary://<api_key>:<api_secret>@<cloud_name>`. Keep it secret: it includes the API secret.
3. On Render: **agentx → Environment → `CLOUDINARY_URL`**, paste the whole value (without a leading `CLOUDINARY_URL=`), Save.
4. Optional, to test it on your PC: add the same line to `server/.env` as `CLOUDINARY_URL=cloudinary://…` and save. Uploads from your PC then go to Cloudinary too.

**Free plan limits (roughly; Cloudinary may change them):** about 25 credits a month, where one credit is about 1 GB stored, or 1 GB viewed, or 1,000 picture resizes; files up to 10 MB each (AGENTX already limits uploads to 8 MB). That's plenty for testing. Cloudinary's dashboard shows what's used; move to a paid Cloudinary plan when the credits run short.

## 7a. Internet calls: Cloudflare relay (TURN)

Calls between a tenant and a landlord go phone-to-phone over the internet and are free. Many mobile networks block that direct path, so the voice then goes through a **relay**. AGENTX uses Cloudflare's. The server asks Cloudflare for short-lived relay passwords and gives them to phones before each call; the secret token never leaves the server.

**Set it up (free to start):**

1. Sign up at **dash.cloudflare.com** (a free account; no domain needed).
2. In the dashboard open **Realtime → TURN Server** and click **Create** (name it `agentx`).
3. Copy the **Turn Token ID** and the **API Token**. The token is shown only once, so copy it straight away.
4. On Render: **agentx → Environment**, set `CLOUDFLARE_TURN_KEY_ID` to the Token ID and `CLOUDFLARE_TURN_API_TOKEN` to the API token. Save.
5. Optional, on your PC: add the same two lines to `server/.env`.

**Cost:** the first 1,000 GB are free, then $0.05 per GB. A voice call uses about 0.5 MB a minute through the relay, and only calls that can't connect directly use it at all, so that's tens of thousands of call hours. Cloudflare's dashboard shows what's used.

**If calls still fail:** the Render logs show `[calls] the Cloudflare relay did not answer: …` when the key is wrong.

## 7b. Error tracking (Sentry) and an uptime check (UptimeRobot)

**Sentry** emails you when something breaks on the server or in someone's browser, with where in the code it happened. It is off until the keys are set. Nothing personal is sent: no IP addresses, phone numbers, emails, message text or what people typed.

1. Sign up at **sentry.io** (the free Developer plan: 5,000 errors a month).
2. Create a project: platform **Node.js**, name it `agentx`.
3. Open **Settings → Projects → agentx → Client Keys (DSN)** and copy the DSN (`https://…@….ingest.sentry.io/…`).
4. On Render: **agentx → Environment**, set `SENTRY_DSN` and `VITE_SENTRY_DSN` to that DSN. Save; it takes effect after the deploy that follows.
5. In Sentry, **Settings → Security & Privacy**: turn on **Prevent Storing of IP Addresses** and keep **Data Scrubber** on.

**UptimeRobot** checks every 5 minutes that the site and its database answer, and emails you when they don't.

1. Sign up at **uptimerobot.com** (free).
2. **Add New Monitor**: type **HTTP(s)**, name `AGENTX`, URL `https://myagentxrent.com/api/health/full`, interval **5 minutes**. Save.
3. It answers 200 when all is well and 503 when the database doesn't answer. (Render's own check uses `/api/health`, which stays 200 while the database is slow, so a slow database never restarts the server.)

On the free Render plan the server sleeps after 15 minutes with no visitors; the 5-minute check also keeps it awake.

## 8. Good to know

- **One server for now.** The live socket (chat and calls) assumes a single copy of the server. More than one copy would need the socket.io Redis adapter.
- **Background jobs** (plan reminders and fees) run inside the same server, with their queue in the database. Nothing extra to set up.
- **Logs:** agentx → Logs.
- **Rolling back:** agentx → Events → pick an older deploy → Rollback.
- **Checking a production build on your PC:**
  1. Run `npm run build`.
  2. From `server`, run `NODE_ENV=production PORT=5055 node src/index.js`. It doesn't read `.env`, so add `DATABASE_URL` if you need the database.
  3. Open http://localhost:5055.

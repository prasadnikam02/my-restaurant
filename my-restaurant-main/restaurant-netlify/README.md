# Restaurant System — Netlify + Online Database

Your full ordering system (site, table QR ordering, kitchen, staff manager) hosted free on Netlify, with orders stored online in a free Postgres database (Neon). The owner changes the menu by editing one file (`menu.json`) on GitHub — the site updates itself.

## What changed vs. the original kit
- `server.js` is now a **Netlify Function** (`netlify/functions/api.js`) — same endpoints, same rules.
- Orders, tables, calls, sold-out items are stored in **Postgres** instead of `data/orders.json`.
- Live updates now use **5-second polling** (serverless can't hold SSE connections).
- QR codes are generated as inline SVG (page shows them the same way).
- Menu stays in `menu.json` — prices always come from it, never from the customer's phone.

## Deploy — step by step (about 20 minutes)

### 1. Create the free database (Neon)
1. Go to **https://neon.tech** → Sign up (free) → **Create project**.
2. Open **Dashboard → Connection string** and copy it (looks like
   `postgresql://user:pass@ep-xxx.aws.neon.tech/neondb?sslmode=require`).
   Tables are created automatically on first use — nothing to run by hand.

### 2. Put the code on GitHub
1. Create a free account at **github.com** → **New repository** → Public or Private → Create.
2. Upload **everything in this folder** (drag & drop): `netlify/`, `public/`, `test/`, `menu.json`, `settings.json`, `netlify.toml`, `package.json`, `package-lock.json`.

### 3. Deploy on Netlify
1. Go to **https://app.netlify.com** → Sign up with GitHub.
2. **Add new site → Import an existing project → GitHub** → pick your repo.
3. Before clicking Deploy, open **Site settings → Environment variables** (or the "Advanced build settings" link) and add:
   - Key: `DATABASE_URL`  Value: *(your Neon connection string)*
4. Click **Deploy**. After ~1 minute you get your live URL, e.g. `https://myrestaurant.netlify.app`.

### 4. Set your restaurant details
- Edit **`settings.json`** on GitHub (pencil icon): restaurant name, number of tables, UPI ID (`upiId`) for real payments, open/closed for takeaway & delivery.
- Set **`publicAddress`** to your Netlify URL (e.g. `https://myrestaurant.netlify.app`) so QR codes point to the live site. Commit — Netlify redeploys automatically.

### 5. Get your staff PIN and open the system
- The PIN is created randomly on first use. Find it in Neon → **Tables → kv → row `meta`** → the `pin` value (or ask me to add a "print PIN" admin trick).
- Open these pages on your site:
  - `/` — customer site (takeaway & delivery)
  - `/t/<code>` — table menu (scan the QR codes)
  - `/staff` — staff login · `/kitchen` — kitchen screen · `/manager` — manager
  - `/manager` → QR codes — print one per table

### 6. How the owner changes the menu
- Open `menu.json` on GitHub → pencil icon → edit:
  - add a dish: `{"id":"dosa","section":"Mains","name":"Masala Dosa","price":159,"photo":"","ingredients":["Potato"],"toppings":[{"name":"Extra ghee","price":20}]}`
  - change a price, rename a dish, or delete its line
- Put dish photos in `public/photos/` and set `"photo": "yourphoto.jpg"`.
- Commit → the live site updates in about a minute. Sold-out toggling day-to-day is one click in the manager page (no redeploy needed).

## Local testing (optional)
```bash
npm install
npm run test:local   # runs the full order flow against an in-memory test database
npm run dev          # netlify dev: http://localhost:8888 (set DATABASE_URL in .env first)
```

## Notes
- Free tiers: Netlify (100k function calls/month) + Neon (0.5 GB) are far more than a restaurant needs.
- Staff login sessions are per server instance; if staff are logged out occasionally, that's the serverless trade-off — logging in again takes 5 seconds.
- The n8n/WhatsApp webhook still works: set `N8N_WEBHOOK_URL` in Netlify environment variables.
- Keep `package-lock.json` committed so the build is reproducible.

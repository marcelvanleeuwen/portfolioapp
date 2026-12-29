# Portfolioapp

My own investment app. I add features step by step, inspired by
[Ghostfolio](https://github.com/ghostfolio/ghostfolio). Ghostfolio is only an example, no code is copied.
The app is made to run on Flux with Orbit, which deploys it from Git.

## What it does

- Log in with one password (encrypted session cookie)
- Search for **ETFs** by ticker, name or ISIN (Yahoo Finance) and add them
- Search for **crypto** by ticker or name and add your coins
- Keep track of several **accounts**, at brokers and crypto exchanges, with their own holdings and totals
- Add, edit and delete buys and sales, including fees
- Import your **Bitvavo** history from a CSV file, with a preview and without duplicates
- Import your **OKX** spot trades and rewards from the trading and funding history (CSV, in English)
- Import your **Mexem** ETF trades from a transaction history or activity statement (CSV, in English). Dividends and shares are not imported
- Download a **backup** of everything you entered, and restore it (page Backup). Restoring only adds what is missing
- See price, value, average buy price, result and share of each investment, with totals in EUR

ETF transactions use the trading currency of the ETF. Coins can also be bought or sold with USDC, USDT or USDG; the app
converts these to euros with the rate of that day. ETF prices come from Yahoo Finance.
Coins and their prices come from Bitvavo. USDT and USDG are not traded there, so they use the dollar rate. Results use the average cost method.

## Built with

Next.js 16 (TypeScript) · Drizzle ORM · PostgreSQL · Tailwind CSS · yahoo-finance2 · iron-session

## Run it on your computer

You need Node.js 24 and PostgreSQL. On a Mac with Homebrew:

```bash
brew install postgresql@18
brew services start postgresql@18     # also starts again when you log in
$(brew --prefix postgresql@18)/bin/createdb portfolio
```

Then set up the app:

```bash
npm install
cp .env.example .env                  # fill in DATABASE_URL and the secrets
npm run hash-password                 # makes APP_PASSWORD_HASH
npm run db:migrate                    # creates the tables
npm run dev                           # http://localhost:3000
```

With this simple setup, `DATABASE_URL` is `postgresql://YOUR_MAC_USER@localhost:5432/portfolio`.

Checks: `npm test` (calculations), `npm run typecheck`, `npm run lint`.

### Add a broker or exchange

Add a line to `src/lib/platforms.ts`. It then shows up in the menu on the accounts page.

### Change the database

1. Edit `src/lib/schema.ts`.
2. Run `npm run db:generate`. This makes a new migration in `drizzle/`.
3. Run `npm run db:migrate`. This updates your database.

## Deploy on Flux Orbit

Go to [orbit.runonflux.com](https://orbit.runonflux.com), connect the repository, choose the `main` branch
and add a PostgreSQL database. Run the app as Enterprise. Otherwise other people may be able to read your
environment variables, including secrets.

Environment variables (see `.env.example`):

- `APP_PORT=3000`, `NODE_VERSION=24`, `BASE_CURRENCY=EUR`
- `APP_PASSWORD_HASH`, `SESSION_SECRET`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`
- `DATABASE_URL`: Orbit sets this when you add its PostgreSQL database

Good to know:

- For Next.js, Orbit only copies the build to the release. `flux.json` makes sure that `drizzle/` and
  `scripts/` are copied too.
- `npm start` runs `scripts/start.mjs`. It starts the web server and updates the database. If the database
  is not ready, it tries again every 10 seconds. There is no `pre-deploy.sh`, because Orbit ignores errors in it.
- The health check is `GET /`. A redirect (3xx) counts as healthy. This does not check the database, so look
  in the app log for database problems.

Still to test on Flux:

- Does the data survive when the app moves to another node?

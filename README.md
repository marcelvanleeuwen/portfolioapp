# Portfolioapp

My own investment app. I add features step by step, inspired by
[Ghostfolio](https://github.com/ghostfolio/ghostfolio). Ghostfolio is only an example, no code is copied.
It runs on my own Kubernetes cluster.

## What it does

- Log in with a username, a password and a code from an authenticator app (2FA), with an encrypted session cookie
- Search for **ETFs** by ticker, name or ISIN (Yahoo Finance) and add them
- Search for **crypto** by ticker or name and add your coins
- Keep track of several **accounts**, at brokers and crypto exchanges, with their own holdings and totals
- Add, edit and delete buys and sales, including fees
- Set a **starting amount** for a coin in an account: only the quantity and date. The price of that day is the starting value, and earlier transactions of that coin in that account no longer count
- **Move** coins to another account (their cost moves along) and **match** an account with the balance the exchange shows; a lower balance counts as sold at the close of that day
- See the **result per year** of your own position on the page of each investment: value at the end minus value at the start, minus what you bought, plus what you sold, and the time-weighted return with a bar per year. Year-end prices are fetched once and kept in the database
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
npm run setup-login                   # username, password and 2FA (QR code)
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

## Deploy on Kubernetes

Every push to `main` is checked (privacy check, tests, lint, types). Then GitHub Actions builds an image with the
`Dockerfile`, starts it with an empty database as a test, and publishes it as
`ghcr.io/marcelvanleeuwen/portfolioapp:main-<run>-<commit>`. See `.github/workflows/image.yml`.

The Kubernetes files are in my gitops repository (`apps/portfolioapp`), which Flux CD applies to the cluster.
To deploy a new version, put the new image tag in `apps/portfolioapp/app.yaml` there.

- The image has no secrets. They come from environment variables at start (see `.env.example`). A Kubernetes
  Secret holds `APP_USERNAME`, `APP_PASSWORD_HASH`, `APP_TOTP_SECRET`, `SESSION_SECRET` and
  `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`. Set the login there with `node scripts/set-portfolio-login.mjs` in the gitops repository.
- `DATABASE_URL` comes from the PostgreSQL database that CloudNativePG makes in the cluster.
- The container starts with `scripts/start.mjs`, which also updates the database.
- The health check is `GET /api/health`.

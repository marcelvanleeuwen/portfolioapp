# Portfolio

Mijn eigen beleggingsapp. Functies worden stap voor stap overgenomen van
[Ghostfolio](https://github.com/ghostfolio/ghostfolio) (alleen als voorbeeld, geen code gekopieerd).
Draait als **Enterprise-app op Flux** via Orbit (deploy vanuit Git).

## Wat werkt

- Inloggen met één wachtwoord (versleutelde sessie-cookie)
- **ETF's**: zoeken op ticker, naam of ISIN (Yahoo Finance) en toevoegen
- Aankopen en verkopen vastleggen, met kosten
- Overzicht met koers, waarde, gemiddelde aankoopprijs, resultaat en verdeling, omgerekend naar EUR

Bedragen van transacties staan in de handelsvaluta van de ETF. Resultaat volgens de gemiddelde-kostprijsmethode.

## Techniek

Next.js 16 (TypeScript) · Prisma 7 · PostgreSQL · Tailwind CSS · yahoo-finance2 · iron-session

## Lokaal ontwikkelen

```bash
npm install
npx prisma dev -d --name portfolio   # lokale PostgreSQL, geen Docker nodig; print de DATABASE_URL
cp .env.example .env                  # vul DATABASE_URL en de geheimen in
npm run hash-password                 # maakt APP_PASSWORD_HASH
npm run db:migrate                    # tabellen aanmaken
npm run dev                           # http://localhost:3000
```

Controles: `npm test` (rekenlogica), `npm run typecheck`, `npm run lint`.

## Deploy op Flux (Enterprise)

Eén Enterprise-app met twee componenten. Enterprise is nodig: zonder Enterprise zijn
omgevingsvariabelen (wachtwoorden!) openbaar leesbaar via de FluxCloud-API.

**Component 1: database**
- Image: `postgres:17`
- Env: `POSTGRES_USER=portfolio`, `POSTGRES_PASSWORD=<sterk wachtwoord>`, `POSTGRES_DB=portfolio`
- Container data: `g:/var/lib/postgresql/data` (primary/standby: één node schrijft, de rest houdt een kopie bij)
- Poort: 5432 alleen intern, niet openbaar maken

**Component 2: app**
- Image: `runonflux/orbit:latest`
- Env:
  - `GIT_REPO_URL=https://github.com/marcelvanleeuwen/portfolio`
  - `GIT_TOKEN=<fine-grained token, alleen lezen op deze repo>`
  - `APP_PORT=3000`
  - `NODE_VERSION=24`
  - `POLLING_INTERVAL=300` (of een GitHub-webhook met `WEBHOOK_SECRET`)
  - `DATABASE_URL=postgresql://portfolio:<wachtwoord>@<database-host>:5432/portfolio`
  - `APP_PASSWORD_HASH`, `SESSION_SECRET`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (zie `.env.example`)
  - `BASE_CURRENCY=EUR`
- Health check: `GET /` geeft een redirect (3xx), dat telt als gezond. `/api/health` geeft `{"status":"ok"}`.
- `pre-deploy.sh` draait de databasemigraties voordat de nieuwe versie start.

**Nog te testen op Flux**
- Of Orbit als Enterprise-app kan draaien.
- Welke hostnaam de app gebruikt om de database-component te bereiken (`<database-host>` hierboven).
- Of Orbit ook devDependencies installeert (TypeScript is nodig voor de build).

# Portfolioapp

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

## Deploy op Flux Orbit

Via [orbit.runonflux.com](https://orbit.runonflux.com): repository koppelen, branch `main`, en een
PostgreSQL-database. Draai de app als Enterprise: anders kunnen omgevingsvariabelen (wachtwoorden!)
openbaar leesbaar zijn.

Omgevingsvariabelen (zie `.env.example`):
- `APP_PORT=3000`, `NODE_VERSION=24`, `BASE_CURRENCY=EUR`
- `DATABASE_URL`
- `APP_PASSWORD_HASH`, `SESSION_SECRET`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`

Goed om te weten:
- Orbit kopieert bij Next.js alleen de build naar de release. `flux.json` zorgt dat ook `prisma/` en
  `scripts/` meegaan.
- `npm start` (`scripts/start.mjs`) start de webserver en draait de databasemigraties, met een nieuwe
  poging elke 10 seconden zolang dat mislukt. Bewust geen `pre-deploy.sh`: Orbit negeert fouten daarin.
- Health check: `GET /` geeft een redirect (3xx), dat telt als gezond. Dit zegt niets over de database;
  kijk daarvoor in de app-log.

**Nog te testen op Flux**
- Of de database-add-on PostgreSQL biedt, en hoe de app die bereikt.
- Of de gegevens een wissel naar een andere node doorstaan.

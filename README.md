# neighborIQ

Neighborhood scores for any US address: crime, amenities, transit, cost, community, disaster risk and nightlife, in one report. Built for people moving somewhere new, especially international students.

**Stack:** React 19 + Vite · NestJS 11 · PostgreSQL 16 (TypeORM) · Claude API · Google Maps Platform, US Census ACS, FEMA OpenFEMA

## Architecture

```mermaid
flowchart LR
    U[Browser] --> W[React app<br/>web/]
    W -- "/score/*, /auth/*" --> A[NestJS API<br/>api/]
    A --> G[Google Geocoding<br/>+ Places]
    A --> DB[(PostgreSQL<br/>score cache)]
    A --> S[Scorers]
    S --> R[US Census<br/>median rent]
    S --> F[FEMA]
    S --> CS[ClaudeService]
    CS --> C[Claude API]
    CS -. "failures, low credit" .-> L[Email alert<br/>via Resend]
```

1. The API geocodes the address with Google. The Google `placeId` identifies the address from then on.
2. Each of the 7 score cards is a separate request (`POST /score/crime`, `/score/amenities`, ...), so one slow or failing source never blocks the others.
3. Before scoring, the API checks the **cache**: one row per `(placeId, category)` in `score_results`, reused for 30 days. A cached address costs nothing to show again.
4. **Rules where data exists, AI where it doesn't.** Amenities, nightlife and transit (Google Places), cost (Census median rent by ZIP, with a labeled Claude estimate as backup) and disaster risk (FEMA declarations) are scored with plain, tested rules. Only crime and community use Claude, through **`ClaudeService`** (`api/src/score/claude.service.ts`), the single place that calls the Claude API. It logs every failure and emails an alert, throttled to once per problem every 6 hours.
5. `POST /score` returns the overall score and says how many categories it is based on.

## Run it locally

You need Node 20+ and Docker.

```bash
# 1. Database
cd api
cp .env.example .env          # fill in at least GOOGLE_GEOCODING_API_KEY
docker compose up db -d

# 2. API (http://localhost:3000)
npm install
npm run migration:run
npm run start:dev

# 3. Web app (http://localhost:5175), in a second terminal
cd ../web
cp .env.example .env          # VITE_GOOGLE_MAPS_API_KEY
npm install
npm run dev
```

Every setting is documented in [`api/.env.example`](api/.env.example) and [`web/.env.example`](web/.env.example). Only the Google key is required. Add an Anthropic key to switch on the crime and community cards.

## Tests

```bash
cd api && npm test
```

The unit tests cover the cache (hit, miss, no caching of failures, one row per address) and every Claude failure path (out of credits, bad key, unparseable answer, AI switched off).

## Repository layout

```
api/   NestJS API: scorers, ClaudeService, cache, auth, Stripe subscriptions
web/   React app: search, results, PDF report, neighborhood chat
```

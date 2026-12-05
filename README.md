# Workiz Payments

A React Native app a field technician uses to collect credit-card and check payments, backed by a real Node.js
server with Redis, deployed to the cloud.

| | |
|---|---|
| **Android APK** | [Latest release](../../releases/latest) (`workiz-payments.apk`, connected to the deployed server) |
| **Live server** | https://server-production-a963b787.up.railway.app (`GET /health`) |
| **Demo login** | `tech@workiz.com` / `Workiz123!` |

> Built with AI assistance (Claude Code). I reviewed, tested and can explain every part of it.

## Architecture

```
┌──────────────────────┐   HTTPS + JWT    ┌───────────────────────────┐        ┌───────────┐
│  app/  (Expo, RN, TS)│ ───────────────► │  server/ (Fastify, TS)    │ ─────► │  Redis    │
│  TanStack Query      │ ◄─────────────── │  Zod validation, bcrypt   │        │ (Railway) │
│  expo-camera + ML Kit│                  │  idempotency, simulation  │        └───────────┘
└──────────┬───────────┘                  └─────────────┬─────────────┘
           │            ┌──────────────────────┐        │
           └──────────► │ shared/  (Zod, TS)   │ ◄──────┘   same validation code on both sides
                        │ Luhn, ABA, OCR parse │
                        └──────────────────────┘
```

npm workspaces monorepo: `app`, `server`, `shared`.

### One payment, end to end

1. Technician enters amount + customer, picks card or check, scans (camera → OCR) or types the details.
2. The form is validated on the phone with the **same Zod schema** (`shared`) the server uses.
3. On "Charge" the app creates an `Idempotency-Key` (UUID) and `POST /payments`.
4. Server: JWT check → simulated latency / random 503 → Zod re-validation → atomically claims the idempotency key
   (`SET NX`) → builds the payment storing **only masked data** → saves everything in one Redis `MULTI`.
5. The app updates the Home stats **optimistically** (instant), then refetches the authoritative numbers.
6. A network error or 503 is retried with exponential backoff **using the same key**: if the server had saved the payment
   and only the response was lost, the original payment is returned and the customer is not charged twice.

## Server

Fastify + TypeScript, Zod, ioredis, `@fastify/jwt`, bcrypt, helmet, rate limiting.

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | rate limited; JWT valid 7 days |
| GET | `/auth/me` | session check on app start |
| POST | `/auth/logout` | revokes the token server-side (deny-list in Redis) |
| POST | `/payments` | requires `Idempotency-Key`; `201` created, `200` replay of the same key |
| GET | `/payments` | filters: `from`, `to`, `method`, `status`; paging; returns totals |
| GET | `/payments/latest` | newest first |
| GET | `/stats` | Home dashboard, computed for the technician's timezone |
| GET | `/health` | pings Redis |

### Simulated latency and errors
As the assignment asks, the server imitates a flaky payment backend (`server/src/app.ts`, switched off with `SIMULATE=false`, always off in tests):

- `POST /payments`, `GET /payments`, `/payments/latest` and `/stats` wait a random 300-1200 ms (`/health` and auth are not delayed);
- about 8% of those requests fail with `503` before processing, and `POST /payments` can also fail **after** the payment was
  already saved (a "lost response"). The app retries with the same `Idempotency-Key`, so the second attempt returns the saved payment (`200`)
  instead of charging twice.

### Redis data model

```
payment:{id}             HASH   one payment (masked fields only)
idx:payments:by_time     ZSET   id scored by createdAt          → date-range queries
idx:payments:method:{m}  SET    ids by method                   → secondary index
idx:payments:status:{s}  SET    ids by status                   → secondary index
idem:{tech}:{key}        STRING {fingerprint, paymentId} + 24h TTL → duplicate prevention
denied:{jti}             STRING logged-out JWTs until they expire
```

Redis has no automatic indexes, so they are maintained by hand inside the same `MULTI` as the payment write
(all-or-nothing). That is the classic trade-off: faster reads, slower writes, more memory.

### Validation rules (researched, shared by app and server)

- **Card:** digits only, 13-19 digits by brand (Amex 15), **Luhn checksum**, brand detection (Visa, Mastercard incl. 2-series,
  Amex, Discover, Diners, JCB), expiry valid through the end of its month and at most 20 years ahead, CVV 3 digits (Amex 4).
- **Check:** routing = 9 digits + **ABA checksum** `3(d1+d4+d7)+7(d2+d5+d8)+(d3+d6+d9) ≡ 0 (mod 10)` + valid Federal Reserve
  prefix; account 4-17 digits; check number 1-6 digits.
- **Amount:** positive, at most 2 decimals, max $50,000, stored as **integer cents** (never floats).

### Security

- The full card number and CVV are validated and **discarded**: only the card brand and last 4 digits are stored (for checks: last 4 of routing and account, and the check number).
  Request bodies are never logged (and sensitive fields are redacted just in case). A test asserts nothing sensitive reaches Redis.
- Passwords are bcrypt hashes, login is rate limited and timing-equalised for unknown emails.
- JWT in `expo-secure-store` (Keychain / Keystore) on the device; logout revokes it on the server.
- Test hooks: a card ending in `0002` is declined (like Stripe's test cards); a check account ending in `0000` bounces.

## App

Expo SDK 58, React Native, TypeScript, Expo Router, TanStack Query.

- **Login** with server-checked credentials; the session survives a restart; logout.
- **Home:** collected today vs a daily goal (ring), change vs yesterday, count / success rate / average, 7-day chart,
  card-vs-check split, latest payments.
- **Add payment** from the `+` button on any tab: amount & customer → type → details → review → result.
  - Card: scan with the camera or type it; **Check: scan only** (routing / account / check number), editable afterwards.
- **Reports:** date range (presets or custom), method and status filters, totals, infinite scroll.

### OCR behind an interface

`app/src/lib/ocr.ts` exposes `OcrService.extractText(image) → string[]`. There are two implementations:
on-device **Google ML Kit** (real, private: images never leave the phone) and a **mock** used automatically in Expo Go,
where native ML Kit is unavailable. Turning text into fields lives in `shared/src/ocr.ts` (pure functions, unit tested,
including a regression test built from real ML Kit output).

## Run it locally

```bash
npm install
docker compose up -d redis          # Redis on :6379
npm run dev -w server               # API on :3000  (SIMULATE=false to disable fake latency/errors)
npm test                            # shared + server integration tests (needs Redis)
npm run typecheck
```

Whole stack in containers: `docker compose up --build`.

App (needs a development build because of ML Kit):

```bash
cd app
npx expo run:android                # builds and installs on an emulator / device
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000 npx expo start --dev-client   # to use a local server
```

Release APK: `cd app/android && ./gradlew assembleRelease`.

> The APK attached to the GitHub Release is signed with the default **debug key** (fine for a test build, not for a store release).
> Android may ask to allow installs from unknown sources, and Play Protect can show a warning for apps outside the Play Store.

## Deployment

The server is built from `server/Dockerfile` on **Railway**, next to a Railway Redis (private network). `railway.json` points at the
Dockerfile and the `/health` check. Environment: `REDIS_URL`, `JWT_SECRET`, `NODE_ENV=production`.

## What I would change next

- Pre-aggregate stats (Redis counters per day) instead of computing them on read; the current approach is O(payments in range).
- Move from a Redis-only store to Postgres for reporting, keeping Redis for idempotency keys and rate limits.
- A real payment processor (tokenised card data so the server never sees a PAN) and refunds / voids.
- Offline queue: store the payment + idempotency key locally and sync when the network returns.
- Refresh tokens and per-technician accounts / multi-tenant data.
- Sign the APK with a release key and publish through EAS / Play.

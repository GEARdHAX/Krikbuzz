# Krikbuzz Live

**Every ball. Every moment. Live.**

Krikbuzz Live is a real-time cricket match centre that brings live scores, ball-by-ball updates, match insights and fan interactions together in one experience.

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

---

## Overview

Following a live match usually means switching between a scoreboard, a commentary feed and a score app. Krikbuzz Live keeps those in one place. Every delivery is stored in PostgreSQL and pushed to connected browsers over WebSocket, so the scoreboard, commentary and fan views stay in step.

The project combines:

- **Live match state:** scoreboard, overs, wickets and run rate, updated from stored deliveries.
- **Ball-by-ball commentary:** each delivery, with runs, extras and wickets.
- **Ask the Match:** questions about the match answered from stored data.
- **Fan interaction:** over predictions, a leaderboard and moderated chat.

## Key Features

Status is marked as **Implemented** only where the code and tests exist in this repository.

### Live Match Centre: Implemented

- Match list and match centre pages (`/` and `/matches/:id`).
- Scoreboard with team score, wickets, overs and run rate, computed from stored balls.
- Live updates over WebSocket. A client that reconnects resumes from the last sequence number it received.

### Ball-by-Ball Commentary: Implemented

- Each delivery is stored with its sequence number, over, batter, bowler, runs, extras and wicket flag.
- Commentary is built from templates for routine deliveries. See [AI Intelligence](#ai-intelligence).

### Ask the Match: Implemented

- Keyword-based questions answered from stored data: current score, top scorer, player runs, most wickets, run rate, last over runs, wickets fallen and overs completed.
- Fragments such as "What is" are answered with a prompt to complete the question.
- Unsupported questions get a refusal rather than a guess.
- Voice input and spoken answers are available in the browser where the Web Speech API is supported.

### AI Commentary: Partially implemented

- Per-ball AI commentary is not wired into the simulator yet. The generator exists in `backend/src/modules/ai/ai.commentary.ts`, but nothing calls it, so the template line is always shown.
- The AI-written path has a deterministic fallback, and each delivery's commentary is cached by ball ID.

### Innings Summary: Implemented, model call off by default

- When an innings ends, the backend builds an innings summary with three highlights from stored deliveries and broadcasts it as an `innings_summary` event.
- The highlights are deterministic. A model can add three lines, but only when `INNINGS_SUMMARY_AI=true` and a provider key is set. It is off by default.

### Match Predictions: Implemented

- Players predict the score bucket for an over.
- A prediction is locked once the over has started.
- Scoring: correct bucket 10 points, adjacent bucket 3 points, otherwise 0.

### Leaderboard: Implemented

- Ranks users by prediction points for each match (`GET /api/matches/:id/leaderboard`).

### Fan Chat: Implemented

- Chat history and sending are available per match.
- Messages are 1 to 300 characters. Each user is limited to 5 messages per 10 seconds, and moderation can reject a message.

### Live Win Probability: Implemented

- A gradient-boosted classifier trained on Cricsheet T20 data (`ml/`), exported to ONNX and run in the backend with `onnxruntime-node` (`backend/src/modules/winprob/`).
- Test-set metrics from the training run: accuracy 0.7486, log loss 0.4786, Brier score 0.1611, expected calibration error 0.0125.

### Wicket Push Alerts: Implemented, in-memory storage

- Browsers can subscribe to Web Push notifications through VAPID keys.
- Subscriptions are held in memory, so they are lost when the backend restarts.

### Offline Shell: Implemented

- A service worker (`frontend/public/sw.js`) caches GET responses (network first) and serves a cached shell for navigation when the network is unavailable.

### Admin Dashboard: Implemented

- Route `/admin`, for admin accounts only. The backend checks the role on every admin request.
- Match control: demo score, simulator state, and a confirmed **Simulate next ball** action.
- System health: API, database, WebSocket client count and simulator state.
- Recent match events, and an AI monitoring table: requests, outcomes, cache hits and average latency per feature since the last restart. Token counts and cost are not recorded.

## How It Works

### System architecture

```mermaid
flowchart LR
    SIM[Match simulator<br/>ticks every 3 s] -->|ball event| DB[(PostgreSQL<br/>via Prisma)]
    DB --> API[Express REST API<br/>/api]
    DB --> WS[WebSocket gateway<br/>/ws]
    SIM -->|in-process event| WS
    WS -->|JSON frames| CLIENTS[React clients]
    API --> CLIENTS
```

### Ask the Match pipeline

```mermaid
flowchart TD
    Q[User question] --> V[Validate length and trim]
    V --> I{Fragment?}
    I -->|yes| P[Ask user to complete the question<br/>no database read]
    I -->|no| C[Keyword intent classifier]
    C --> U{Supported intent?}
    U -->|no| R[Refusal message]
    U -->|yes| D[Read stored match data]
    D --> A[Template answer]
```

Ask the Match makes no AI calls. See [AI Intelligence](#ai-intelligence).

## Tech Stack

| Technology | Purpose | Where it is used |
|---|---|---|
| React 18, TypeScript, Vite | Single-page web app | `frontend/` |
| Tailwind CSS, shadcn-style components (Radix UI) | Styling and accessible UI primitives | `frontend/src/components/ui/` |
| TanStack Query, Zustand | Server state and client state | `frontend/src/` |
| React Hook Form, Zod | Form handling and validation | `frontend/src/components/` |
| Sonner | Toast notifications | `frontend/src/components/` |
| uPlot | Win-probability chart | `frontend/src/components/winprob/` |
| Node.js 22, Express, TypeScript | HTTP API and server | `backend/` |
| `ws` | WebSocket server | `backend/src/realtime/wsGateway.ts` |
| Prisma 5, PostgreSQL 16 | Data access and storage | `backend/prisma/schema.prisma` |
| JWT, bcryptjs | Authentication | `backend/src/modules/auth/` |
| Zod | Request validation | `backend/src/middleware/` (`validateBody`) |
| `web-push` | Wicket push alerts | `backend/src/modules/push/` |
| `onnxruntime-node` | Win-probability inference | `backend/src/modules/winprob/` |
| Vitest, Supertest, Playwright, axe | Tests | `tests/` |
| Docker Compose | Local PostgreSQL and Redis containers | `docker-compose.yml` |

Redis Pub/Sub is optional. Set `REDIS_URL` and `REDIS_PUBSUB=true` to fan out balls across backend instances. With one instance, the in-memory bus (`backend/src/realtime/pubsub.ts`) is enough. The Redis bus is in `backend/src/realtime/redisPubSub.ts`.

## Project Architecture

| Component | Responsibility | Location |
|---|---|---|
| Frontend | Renders pages, calls the API and opens the WebSocket | `frontend/src/` |
| Backend API | REST routes for auth, matches, chat, predictions, AI and push | `backend/src/app.ts` and `backend/src/modules/` |
| Match simulator | Generates a delivery every 3 seconds for the `demo` match and stores it | `backend/src/modules/simulator/` |
| Database | Stores users, matches, balls, predictions and chat messages | `backend/prisma/schema.prisma` |
| WebSocket layer | Sends match events to subscribed clients and replays missed balls | `backend/src/realtime/` |
| AI module | Commentary, Ask the Match and innings summary | `backend/src/modules/ai/` |
| Win probability | Runs the ONNX model | `backend/src/modules/winprob/` |

The simulator emits events in-process. The WebSocket gateway listens for them and forwards them to clients subscribed to that match.

## Project Structure

```
Krikbuzz/
├── backend/                 Express API, WebSocket gateway, Prisma schema, simulator
│   ├── prisma/              schema.prisma and seed.ts (seeds an admin user)
│   └── src/
│       ├── modules/         auth, matches, chat, predictions, ai, simulator, winprob, push
│       ├── realtime/        WebSocket gateway and in-memory Pub/Sub bus
│       ├── middleware/      auth, validation and error handling
│       └── config/          environment and database client
├── frontend/                React + Vite web app
│   ├── public/              Static files and the service worker (sw.js)
│   └── src/
│       ├── pages/           Matches, match centre, leaderboard, auth
│       ├── components/      Feature components and shadcn-style UI primitives
│       └── lib/             API client, WebSocket client and helpers
├── tests/                   Test suites by milestone (M1–M7, G1, G2, WP, Bonus)
├── ml/                      Win-probability training code and model files
├── load/                    WebSocket load-test script (ws-50-clients.js)
├── docker-compose.yml       Local PostgreSQL and Redis containers
└── .env.example             Environment variable template
```

## Getting Started

### Prerequisites

- Node.js 22
- npm
- PostgreSQL 16 (local, or the included Docker Compose service)
- Redis is optional. It is used only when `REDIS_PUBSUB=true`.

### 1. Start PostgreSQL (optional, with Docker)

```bash
docker compose up -d postgres
```

### 2. Configure environment

Copy `.env.example` to `backend/.env`. The backend loads it from its own folder when started with `npm run dev` from `backend/`. Replace `JWT_SECRET`, the admin password and any API keys with your own values. See [Environment Variables](#environment-variables).

Optional: copy `frontend/.env.example` to `frontend/.env`. Leave `VITE_API_URL` empty for local development.

### 3. Backend

```bash
cd backend
npm install
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
npm run dev
```

The API runs on `http://localhost:4000`.

### 4. Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

The app runs on `http://localhost:5173`. Vite proxies `/api` and `/ws` to port 4000.

## Environment Variables

Values in `.env.example` are placeholders. Keep real values out of version control.

| Variable | Description | Required |
|---|---|---|
| `PORT` | Backend port. Default `4000`. | No |
| `NODE_ENV` | `development`, `test` or `production`. | No |
| `CLIENT_URL` | Frontend origin allowed by CORS. Default `http://localhost:5173`. | No |
| `DATABASE_URL` | PostgreSQL connection string used by Prisma. | Yes |
| `REDIS_URL` | Redis connection for Pub/Sub. Used only when `REDIS_PUBSUB=true`. | No |
| `REDIS_PUBSUB` | `true` to share balls across instances through Redis. Default `false`. | No |
| `SIMULATOR_ENABLED` | `false` on any instance that should not write balls. Default `true`. | No |
| `COMMENTARY_AI` | Reserved. Has no effect until per-ball AI commentary is wired into the simulator. Default `false`. | No |
| `JWT_SECRET` | Secret used to sign login tokens. At least 16 characters. | Yes |
| `JWT_EXPIRES_IN` | Token lifetime, for example `7d`. | No |
| `ADMIN_EMAIL` | Email of the admin user created by the seed script. | No |
| `ADMIN_PASSWORD` | Password for the seeded admin user. At least 8 characters. | No |
| `ADMIN_NAME` | Display name for the seeded admin user. | No |
| `AI_PROVIDER` | Listed in the template. Not read by the running code. | No |
| `INNINGS_SUMMARY_AI` | `true` lets the innings summary call a model. Default `false`. | No |
| `GROQ_API_KEY` | Key for the innings summary model. Tried first. | No |
| `OPENROUTER_API_KEY` | Key for the innings summary model. Tried second. | No |
| `GEMINI_API_KEY` | Key for the innings summary model. Tried third. | No |
| `VAPID_PUBLIC_KEY` | Web Push public key. Generate with `npx web-push generate-vapid-keys --json`. | Only for push alerts |
| `VAPID_PRIVATE_KEY` | Web Push private key. Keep it secret. | Only for push alerts |
| `VAPID_SUBJECT` | Contact address for Web Push, for example `mailto:you@example.com`. | Only for push alerts |

### Frontend (`frontend/.env`)

| Variable | Description | Required |
|---|---|---|
| `VITE_API_URL` | Backend base URL. Empty uses the Vite proxy in development. Set it when the frontend and API are on different hosts; the WebSocket then uses the same host. | No |

Variables are read at build time. Only `VITE_`-prefixed variables reach the browser, so never put secrets there.

## Real-Time Match Engine

- **Event generation:** the simulator produces one delivery every 3 seconds for the `demo` match. When an innings completes, the demo match resets for the next innings.
- **Persistence:** each delivery is written to the `Ball` table with a sequence number. The `OutboxEvent` table is defined in the schema.
- **Event sequencing:** clients track the highest sequence number they have received.
- **WebSocket endpoint:** `ws://<host>/ws?matchId=<id>&since=<seq>`. The `since` parameter is optional. When it is set, the server replays stored balls with a higher sequence number before sending live events.
- **Reconnection:** the frontend client reconnects every 2 seconds. It shows "reconnecting" while the browser is online and "offline" when it is not.
- **Event types:** `ball`, `chat`, `leaderboard`, `winprob` and `innings_summary`.

## AI Intelligence

**Implemented:**

- **Deterministic Ask the Match.** Questions are matched to intents by keyword, and answers are built from stored balls and match totals. No model is called.
- **Grounded answers only.** Unsupported questions receive a refusal.
- **Innings summary.** Built from stored deliveries. A model is called only if `INNINGS_SUMMARY_AI=true` and a key is set. It has a 6-second timeout, and the deterministic highlights are used if the call fails.
- **Commentary fallback.** Templates are used whenever `COMMENTARY_AI` is off, no provider is set, or a call fails.
- **AI usage log.** Each model call writes one JSON line: feature, match, provider, model, latency and status. Prompts, responses and keys are never logged. Token counts are not recorded, because the providers in use don't return them to this code. The admin page shows request, outcome, cache-hit and latency counters since the last restart.

### Logs

The backend writes JSON lines to its console:

- **Requests:** `{"type":"request","method":"GET","path":"/api/health","status":200,"ms":3}`. The query string, headers and bodies are not logged.
- **AI calls:** `{"type":"ai_usage","feature":"INNINGS_SUMMARY","matchId":"demo","provider":"groq","model":"openai/gpt-oss-20b","latencyMs":412,"status":"SUCCESS"}`. The status is `SUCCESS`, `FAILED` or `TIMEOUT`.

AI lines appear only when a model call happens, which needs `INNINGS_SUMMARY_AI=true` and a provider key. With the default `false`, none are written. On Render, view them in the service's Logs tab.

**Planned, not implemented:**

- LLM answers for open-ended questions such as "why is momentum changing?".
- Request coalescing for model calls, and caching beyond commentary (commentary is already cached by ball ID).
- Per-user and per-match limits on AI calls.
- Token counts, cost estimates and persistent usage history.
- Guardrails on model output (validation against stored data).

## API Reference

### REST endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/auth/signup` | Create an account |
| POST | `/api/auth/login` | Log in and receive a token |
| GET | `/api/auth/me` | Current user (requires login) |
| GET | `/api/matches` | List matches |
| GET | `/api/matches/:id` | Match details and scoreboard |
| GET | `/api/matches/:id/balls` | Balls since a sequence number |
| GET | `/api/matches/:id/chat` | Chat history |
| POST | `/api/matches/:id/chat` | Send a chat message (requires login) |
| POST | `/api/matches/:id/predictions` | Submit a prediction (requires login) |
| GET | `/api/matches/:id/leaderboard` | Leaderboard |
| GET | `/api/matches/:id/winprob` | Win probability for the current match state |
| POST | `/api/matches/:id/ask` | Ask the Match |
| GET | `/api/push/public-key` | Web Push public key |
| POST | `/api/push/subscribe` | Save a push subscription |
| GET | `/api/admin/status` | Admin status: API, database, WebSocket, simulator and recent balls (admin only) |
| POST | `/api/matches/:id/simulate` | Simulate one ball (admin only; returns 429 while one is in progress) |

### WebSocket

- **URL:** `/ws?matchId=<id>&since=<seq>`
- **Frames:** each message is JSON with a `type` field: `ball`, `chat`, `leaderboard`, `winprob` or `innings_summary`.
- **Reconnection:** send the last sequence number as `since` to resume without gaps.

## Test Logins

- **Fan account:** sign up at `/profile` with any email address. The sign-up form lists the password rules.
- **Admin account:** not published in this repository. Admin access is created by the seed script from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## Testing

Run these from the `backend/` or `frontend/` folder:

| Command | Scope |
|---|---|
| `npm run test:m1` … `npm run test:m6` | Backend milestone suites (in `backend/`) |
| `npm run test:g1`, `npm run test:g2` | Backend suites for pub/sub and innings summary (in `backend/`) |
| `npm run test:m7:unit` | Frontend unit tests (in `frontend/`) |
| `npm run test:m7:browser` | Playwright browser tests, including accessibility checks (in `frontend/`) |
| `npm run test:m7` | Unit, browser and type checks together (in `frontend/`) |

Test areas include the match engine, the REST API, the WebSocket gateway, Ask the Match, the innings summary, the accessibility and responsive layout. No coverage percentage is published.

The browser tests need the backend and frontend to be running, or the Playwright config to start them.

## Deployment

The full guide is in [DEPLOYMENT.md](DEPLOYMENT.md). It covers the planned hosting: the frontend on Vercel (with `frontend/vercel.json`), the backend on Render (with the build and start commands), and a managed PostgreSQL database. The deployment has not been verified end to end.

Things to consider before a public deployment:

- **WebSocket hosting:** the host must support long-lived WebSocket connections on the `/ws` path.
- **Database:** `DATABASE_URL` must point to a managed PostgreSQL instance.
- **Secrets:** set `JWT_SECRET`, admin credentials, API keys and VAPID keys through the host's secret store.
- **Single instance:** the WebSocket gateway, the Pub/Sub bus, push subscriptions and chat rate limits are held in memory. Running more than one backend instance will not share them.
- **Load:** `load/ws-50-clients.js` is a WebSocket load script. No load-test results are recorded in this repository, so no capacity figure is claimed.

## Roadmap

**Implemented**

- Live match centre, ball-by-ball updates and WebSocket replay
- Deterministic Ask the Match
- Predictions and leaderboard
- Moderated fan chat
- Win probability
- Wicket push alerts (in-memory)
- Offline shell
- Admin dashboard with AI call counters since restart
- Optional Redis Pub/Sub for ball fan-out across instances (tested with two gateways; not load-tested on two live instances)
- Innings summary with optional model call
- Ask the Match phrasing variants and incomplete-question handling

**In progress**

- None recorded

**Planned**

- Load test with a second backend instance behind Redis Pub/Sub
- Model-based answers for open-ended questions, with caching and call limits
- Persistent push subscriptions
- AI cost estimates and persistent usage history

## Contributing

1. Read the architecture section above first.
2. Follow the existing code conventions in the module you change.
3. Keep changes focused on one feature.
4. Run the relevant test suite before submitting.
5. Never commit `.env` files or API keys.
6. Describe what changed and why in the pull request.

## License

No license file is included in this repository. All rights are reserved by the project owner until a license is added.

---

*Built for cricket fans who don't want to miss a moment.*

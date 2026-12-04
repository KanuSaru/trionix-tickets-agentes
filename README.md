# Trionix Tickets — support desk with agents

English · [Español](README.es.md)

A REST API and single-page frontend for handling the technical support tickets of a (fictional) IT company, Trionix Labs, and the agents who work them. **Express 5** validates every request with **Joi** and stores the data in **MongoDB** through **Mongoose**, in two related collections: `tickets` and `agents`. Each ticket can have an assigned agent (an `ObjectId` reference) that the API returns already resolved with `populate`. A static HTML/CSS/JS frontend uses the API with `fetch`, without page reloads.

Coursework for *Backend Web Development · Node.js* (second-term exam), Universidad Simón Bolívar. Author: Erick Fabián Donado Fonseca. Instructor: Rafael Pérez Meriño. It was submitted in Spanish; the code, API and UI were switched to English afterwards.

![The tickets view](docs/screenshot.png)

## Stack

Node.js (≥ 20) · Express 5 · Joi · MongoDB Atlas + Mongoose · HTML/CSS/JS · dotenv

## Run it locally

```bash
git clone https://github.com/KanuSaru/trionix-tickets-agentes.git
cd trionix-tickets-agentes
npm install
cp .env.example .env        # and set MONGODB_URI (local or Atlas)
npm run seed                # (optional) loads 4 agents and 6 tickets — DELETES existing data
npm run dev                 # http://localhost:3000
```

With the server running, in another terminal:

```bash
npm run test:api                                        # tests every endpoint against localhost
BASE_URL=https://your-app.example.com npm run test:api  # the same against a deployment
```

The script creates its own data, checks every status code (200/201/204/400/404/409) in 53 checks, and deletes the data at the end.

## Run with Docker

Needs Docker with Compose v2. `compose.yaml` starts the app and a MongoDB 8 server (data in the `mongo-data` volume); no `.env` file is used, because compose sets `MONGODB_URI=mongodb://mongo:27017/trionix`.

```bash
docker compose up -d --build --wait         # http://localhost:3000 (another host port: APP_PORT=8080 docker compose up …)
docker compose run --rm app node seed.js    # (optional) sample data — DELETES existing data
npm run test:api                            # the 53 API checks against the container (with APP_PORT, also set BASE_URL=http://localhost:$APP_PORT)
docker compose down                         # add -v to also delete the database volume
```

The image alone, against a MongoDB of your own: `docker build -t trionix-tickets .` and `docker run -p 3000:3000 -e MONGODB_URI=… trionix-tickets`. The image runs as a non-root user and has a healthcheck on `/api/health`. CI (`.github/workflows/docker.yml`) builds it, starts the stack and runs the API tests on pushes to `main` and on pull requests.

## Environment variables

| Variable      | Required | Description |
|---------------|----------|-------------|
| `MONGODB_URI` | Yes      | MongoDB connection string. In production, the MongoDB Atlas one (`mongodb+srv://…/trionix`). |
| `PORT`        | No       | HTTP port. Defaults to `3000`; Render and Railway set it themselves. |

Real values go in `.env` (locally) or in the host's dashboard (production). `.env` and `node_modules/` are in `.gitignore`.

## Layout

```
├── public/        index.html, styles.css, main.js (frontend)
├── models/        Ticket.js, Agent.js (Mongoose schemas)
├── routes/        tickets.js, agents.js (routes + Joi schemas)
├── middleware/    validate.js (Joi and ObjectId checks), errors.js (uniform error handling)
├── tests/         api-test.js (automatic API test)
├── docs/          screenshot.png
├── .github/       workflows/docker.yml (CI: build the image + API tests)
├── Dockerfile     production image
├── compose.yaml   app + MongoDB for Docker
├── db.js          MongoDB connection
├── seed.js        sample data
└── app.js         Express startup
```

## Endpoints

Every error has the same shape: `{ "error": "readable message" }`.

### Tickets

| Method | Route | Responses |
|---|---|---|
| GET | `/api/tickets?status=&priority=&q=` | 200 (with `agent` resolved) · 400 invalid filter |
| GET | `/api/tickets/:id` | 200 · 400 malformed id · 404 |
| POST | `/api/tickets` | 201 (status is always `open`) · 400 |
| PUT | `/api/tickets/:id` | 200 · 400 · 404 |
| DELETE | `/api/tickets/:id` | 204 · 400 · 404 |
| POST | `/api/tickets/:id/comments` | 201 · 400 · 404 |
| POST | `/api/tickets/:id/assign` `{ "agentId": "…" }` | 200 · 400 (malformed ids or inactive agent) · 404 (ticket or agent doesn't exist) |

### Agents

| Method | Route | Responses |
|---|---|---|
| GET | `/api/agents?specialty=&active=` | 200 · 400 invalid filter |
| GET | `/api/agents/stats` | 200 |
| GET | `/api/agents/:id` | 200 · 400 · 404 |
| GET | `/api/agents/:id/tickets` | 200 · 400 · 404 |
| POST | `/api/agents` | 201 · 400 (Joi or duplicate email) |
| PUT | `/api/agents/:id` | 200 · 400 (Joi or duplicate email) · 404 |
| DELETE | `/api/agents/:id` | 204 · 400 · 404 · **409** if it has open tickets assigned |

Values: `priority` is `low`, `medium` or `high`; `status` is `open` or `resolved`; `specialty` is `networks`, `software`, `hardware` or `general`.

A ticket with its agent resolved:

```json
{
  "_id": "6710…",
  "customer": "Distribuidora Caribe",
  "subject": "No internet connection at the north office",
  "priority": "high",
  "status": "open",
  "comments": [{ "author": "Laura Gómez", "text": "Checking the main router…", "date": "…" }],
  "agentId": "670f…",
  "agent": { "_id": "670f…", "name": "Laura Gómez", "specialty": "networks" },
  "createdAt": "…",
  "updatedAt": "…"
}
```

## Design decisions

- **Duplicate email:** `unique: true` creates a unique index in MongoDB. A repeat makes the database throw a `code: 11000` error (not a `ValidationError`); `middleware/errors.js` catches it and answers **400** with a readable message.
- **Resolved agent:** the routes use `.populate("agentId", "name specialty")`. The `Ticket` model's `toJSON` transform exposes that object as `agent` (or `null` when unassigned) and keeps `agentId` as the plain id.
- **Route order:** `/api/agents/stats` is declared before `/api/agents/:id`.
- **Deleting an agent:** with *open* tickets → 409. With only resolved tickets, the agent is deleted and those tickets become unassigned, so no broken references are left.
- **Indexes in production:** on startup, `app.js` runs `createIndexes()` on both models before `app.listen`, so the unique `email` index exists on Atlas too.

## Extras beyond the assignment

1. **`GET /api/agents/stats`** — an aggregation with `$lookup` from `agents` to `tickets` that counts each agent's `open` and `resolved` tickets.
2. **`GET /api/tickets?q=text`** — a case-insensitive `$regex` search (with the text escaped) over `subject` and `customer`.
3. **A compound index `{ agentId: 1, status: 1 }` on `tickets`**, indexing what is filtered often: `GET /api/agents/:id/tickets` (filters by `agentId`), the 409 rule when deleting an agent (`{ agentId, status: "open" }`, both fields of the index) and the stats `$lookup` (finds tickets by `agentId`). With `agentId` first, the index serves queries by agent and by agent + status.

## Deployment

It ran on Railway (deployed from this repository: build `npm install`, start `npm start`) with a free MongoDB Atlas M0 cluster, and `MONGODB_URI` set in Railway's *Environment* panel, never in the code. That deployment is no longer running; run it locally as shown above. A quick production check is `GET /api/health` → `{ "ok": true, "database": "connected" }`.

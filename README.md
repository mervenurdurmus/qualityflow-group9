# QualityFlow

CENG413 (Software Quality Standards) term project, Group 9.

QualityFlow tracks requirements, sprints and tests in one web application — a small
mix of Jira and TestRail. The status of a requirement is never typed in by hand: it
follows from the results of its tests.

**Traceability chain:** epic → requirement → test case → step → result

**Live on VibeHub:** _link will be added after the first deploy_

## Roles

| Role | What they do |
| --- | --- |
| Manager / PM | Creates the project, enters epics with a priority, opens sprints and puts requirements in them |
| Business analyst | Writes functional requirements under each epic, adds acceptance criteria, keeps them up to date |
| QA analyst | Writes test cases linked to requirements, adds ordered steps, runs tests and records step results |

## Status rules

| If | Then |
| --- | --- |
| Any step of a test failed | The test failed |
| All steps passed | The test passed |
| All tests of a requirement passed | Requirement: verified |
| Any test of a requirement failed | Requirement: failed |
| Some tests have not run yet | Requirement: waiting for tests |
| The requirement has no tests | Requirement: no tests |

## Current state

| Step | Scope | State |
| --- | --- | --- |
| 1 | Skeleton: Express + EJS, health endpoints, PostgreSQL schema, Docker, CI pipeline | done |
| 2 | Projects, epics, requirements, test cases (FR-01 to FR-13) | next |
| 3 | Sprints, test execution, derived status, live sprint board (FR-14 to FR-24) | planned |
| 4 | Security findings, demo data (`npm run seed`), Market page | planned |

## Tech stack

- Node.js 24, Express 5, EJS templates rendered on the server (one service, no separate frontend)
- PostgreSQL through the `pg` package
- Tests: `node --test` and supertest
- Docker multi-stage build, GitHub Actions pipeline

## Project layout

```
server.js          entry point: settings, database pool, HTTP server, graceful shutdown
app.js             createApp(db): health endpoints, middleware, routes
src/db.js          PostgreSQL access and the startup migration
src/schema.js      idempotent schema (CREATE TABLE IF NOT EXISTS)
views/             EJS templates
public/            CSS (and later browser scripts)
test/              unit tests, no database needed
```

## Run locally

Requirements: Docker (with Compose).

```bash
cp .env.example .env        # then set POSTGRES_PASSWORD in .env
docker compose up --build
```

Open <http://localhost:8080>. Check the health endpoints:

```bash
curl http://localhost:8080/healthz   # liveness: always 200
curl http://localhost:8080/readyz    # readiness: 200 when the database is reachable, else 503
```

Stop and remove everything, including the local database volume:

```bash
docker compose down -v
```

## Environment variables

All settings come from environment variables. There are no secrets in the code or in
the Dockerfile; `.env` is ignored by git and only `.env.example` is committed.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Port the app listens on |
| `DATABASE_URL` | none | PostgreSQL connection string. On VibeHub it is injected by the linked PostgreSQL component |
| `APP_VERSION` | version in `package.json` | Shown on the overview page |
| `POSTGRES_PASSWORD` | none | Local only: password of the database container in `compose.yaml` |

## Tests and checks

```bash
npm ci
npm run lint            # code quality (eslint)
npm test                # unit tests
npm run test:coverage   # unit tests with a coverage report
npm run sast            # security rules (eslint-plugin-security)
npm audit --audit-level=high
```

The tests use fake database objects, so they need no PostgreSQL server.

## Pipeline

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests. Each
stage runs only if the previous one is green:

1. Lint — eslint
2. Unit tests with coverage — `node --test --experimental-test-coverage`
3. SAST — eslint-plugin-security
4. Secret scan — gitleaks (whole git history)
5. Dependency scan — `npm audit --audit-level=high`
6. Dockerfile lint — hadolint
7. Docker build, container smoke test, CycloneDX SBOM uploaded as an artifact

## Platform rules followed

- Stateless: nothing is written to the file system, all data is in PostgreSQL
- Listens on `PORT`; settings and keys only from environment variables
- `/healthz` and `/readyz` are registered before any middleware
- SIGTERM starts a graceful shutdown with a 20 second limit
- Image: multi-stage, pinned base image, tests run in the build, production dependencies only, non-root `USER node`, `HEALTHCHECK` on `/healthz`
- CPU and memory requests and limits are set on the VibeHub service

## Demo scenario

Create a project → add an epic → write a requirement → write a test case with steps →
put the requirement in a sprint → run the test → fail one step → the board shows the
requirement as **failed** → run it again with all steps passing → **verified**.

## AI use

AI assistants were used. See [AI-LOG.md](AI-LOG.md) for which tool did what, what we
changed and the mistakes it made.

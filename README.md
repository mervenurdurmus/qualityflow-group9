# QualityFlow

CENG413 (Software Quality Standards) term project, Group 9.

QualityFlow tracks requirements, sprints and tests in one web application — a small
mix of Jira and TestRail. The status of a requirement is never typed in by hand: it
follows from the results of its tests.

**Traceability chain:** epic → requirement → test case → step → result

**Live on VibeHub:** <https://ceng413-group-9-qualityflow.okan-uni.atptech.services>

## Roles

| Role | What they do | Where |
| --- | --- | --- |
| Manager / PM | Creates the project, enters epics with a priority, opens sprints and puts requirements in them | Epics and Sprints tabs |
| Business analyst | Writes functional requirements under each epic, adds acceptance criteria, keeps them up to date | Epics and Requirements tabs |
| QA analyst | Writes test cases linked to requirements, adds ordered steps, runs tests and records step results | Test cases tab |

There is no login: the roles describe who uses which screen, they are not enforced.

## Status rules

| If | Then |
| --- | --- |
| Any step of a test failed | The test failed |
| All steps passed | The test passed |
| All tests of a requirement passed | Requirement: verified |
| Any test of a requirement failed | Requirement: failed |
| Some tests have not run yet | Requirement: waiting for tests |
| The requirement has no tests | Requirement: no tests |

These rules are pure functions in `src/status.js` (`testResult`, `requirementStatus`)
and are the most tested part of the code. No status is stored in the database: every
page works it out from the step results of the latest run of each test case.

## Features

| | Feature | Where in the app |
| --- | --- | --- |
| FR-01 | Create a project | Start page → New project |
| FR-02 | Edit a project | Project page → Project settings |
| FR-03 | Archive and restore a project | Project settings; folded "Archived" list on the start page |
| FR-04 | Epics with a priority: create, edit, delete | Epics tab (ordered high → medium → low) |
| FR-05 | Create a requirement under an epic, with acceptance criteria | Epics tab → Add requirement |
| FR-06 | Edit a requirement | Requirement page → Edit requirement |
| FR-07 | Filter requirements by epic, status and sprint | Requirements tab |
| FR-08 | See the tests linked to a requirement | Requirement page |
| FR-09 | Create a test case | Test cases tab |
| FR-10 | Link a test case to one or more requirements | Test case page → Covers requirements |
| FR-11 | Ordered steps: add, delete, move up and down | Test case page → Steps |
| FR-12 | Edit a test case | Test case page → Edit test case |
| FR-13 | Copy a test case with its steps and links | Test case page → Copy test case |
| FR-14 | Create a sprint | Sprints tab |
| FR-15 | Add a requirement to a sprint | Sprint page |
| FR-16 | Remove a requirement from a sprint | Sprint page |
| FR-17 | Sprint states: planned → active → closed | Sprint page |
| FR-18 | Start a test run | Test case page → Start test run |
| FR-19 | Pass or fail every step, with a note | Run page |
| FR-20 | Test result derived from its steps | Run page, test lists |
| FR-21 | Requirement status derived from its tests | Everywhere a requirement is shown |
| FR-22 | Sprint board with one column per status | Sprint page |
| FR-23 | The board updates itself without a reload | Sprint page (`public/refresh.js`) |
| FR-25 | Start page: every project with the status of its requirements, kept up to date without a reload | Start page (`public/refresh.js`) |
| FR-24 | History of test runs | Test case page → Runs |

## Design

- The start page is the project list: the app name, one sentence about its purpose, and one row per project. Each row has a bar with one block per requirement, in the colour of its status, so the state of a project is visible before opening it.
- The interface is black and white. The only colours are the four statuses (verified, failed, waiting for tests, no tests), so a colour always means a test result.
- Fonts: IBM Plex Sans for text and IBM Plex Mono for the app name, numbers and labels. The font files are in `public/fonts` (SIL Open Font License, the licence texts are next to them) because the Content-Security-Policy allows no outside address.

## Tech stack

- Node.js 24, Express 5, EJS templates rendered on the server (one service, no separate frontend)
- PostgreSQL through the `pg` package
- Tests: `node --test` and supertest
- Docker multi-stage build, GitHub Actions pipeline

## Project layout

```
server.js            entry point: settings, database pool, HTTP server, graceful shutdown
app.js               createApp(db, store): health endpoints, middleware, routes
src/schema.js        idempotent schema (CREATE TABLE IF NOT EXISTS)
src/db.js            PostgreSQL pool and the startup migration
src/store.js         every SQL statement of the app, all parameterized
src/forms.js         reads and checks what a form sent
src/status.js        the status rules and other pure functions
src/priority.js      epic priorities and their order
src/project-status.js  loads the results of a project and derives the statuses
src/routes/          one file per area: projects, requirements, test-cases, runs, sprints
src/demo-data.js     the demo project created by `npm run seed`
scripts/seed.js      command-line entry of `npm run seed`
views/               EJS templates (views/partials: shared pieces)
public/              style.css, the fonts and refresh.js, the only script that runs in the browser
test/                unit and route tests; no database needed
```

How a request is handled, the same way in every route: read the id from the URL →
read and check the form (`src/forms.js`) → on a mistake show the page again with the
message (400) → otherwise save through `src/store.js` and redirect (303) to the page
that shows the result.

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

## Demo data

With the compose stack running, in a second terminal:

```bash
npm ci
npm run seed
```

This creates the project **Mobile Banking App**: three epics, six requirements, five
test cases and two sprints, with test runs chosen so that the board of Sprint 1 has a
card in every column. Running it again changes nothing.

`npm run seed` uses `DATABASE_URL` when it is set; otherwise it connects to the compose
database on `localhost:5432` with the `POSTGRES_PASSWORD` from `.env`.

## Environment variables

All settings come from environment variables. There are no secrets in the code or in
the Dockerfile; `.env` is ignored by git and only `.env.example` is committed.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Port the app listens on |
| `DATABASE_URL` | none | PostgreSQL connection string. On VibeHub it is injected by the linked PostgreSQL component |
| `APP_VERSION` | version in `package.json` | Shown at the bottom of every page |
| `POSTGRES_PASSWORD` | none | Local only: password of the database container in `compose.yaml` |

## Tests and checks

```bash
npm ci
npm run lint            # code quality (eslint)
npm test                # unit and route tests
npm run test:coverage   # the same tests with a coverage report
npm run sast            # security rules (eslint-plugin-security)
npm audit --audit-level=high
```

The tests need no PostgreSQL server. Route tests run the real Express app against an
in-memory store (`test/helpers/fake-store.js`). The SQL in `src/store.js` is not covered by
automated tests yet; it was checked by hand against PostgreSQL with `docker compose` and the
demo data. Integration tests against a real PostgreSQL in the pipeline are the next step.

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
- Runtime image: Debian security updates installed, npm removed (its bundled packages were what the image scan reported)
- CPU and memory requests and limits are set on the VibeHub service

## Security

- Every SQL statement uses parameters (`$1`, `$2`); user input is never put into SQL text
- EJS escapes everything it prints, so text typed by a user cannot become HTML
- Security headers on every page, including a Content-Security-Policy that allows only our own files (no inline scripts)
- Ids from the URL and all form fields are checked before use; changes are made only with POST

## Demo scenario

On an empty database: create a project → add an epic → write a requirement → write a
test case with steps and tick the requirement → put the requirement in a sprint and
start it → run the test → fail one step → the board shows the requirement as
**failed** → run it again with all steps passing → **verified**.

With the demo data: open the board of Sprint 1 in one window. In a second window open
the test case "Password reset link", open its run (under Runs) and pass the two open
steps. The card "Reset a forgotten password" moves from
**Waiting for tests** to **Verified** without a reload.

## Known limits

- No login and no permissions: anyone who can open the site can change the data
- An archived project is hidden from the list but can still be changed through its link
- A test run cannot be marked as finished, and evidence files cannot be attached

## AI use

AI assistants were used. See [AI-LOG.md](AI-LOG.md) for which tool did what, what we
changed and the mistakes it made.

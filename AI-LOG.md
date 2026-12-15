# AI use log

AI assistants were allowed in this project with four rules from the course: we can
explain every line, we keep this log, no keys or passwords go into a chat or the
repository, and AI-written code passes the same pipeline checks as any other code.

## Who did what

- **Our decisions:** the choice of EJS, the file structure (`src/routes` with one file per area, `src/store.js` for all SQL, `src/status.js` for the rules, `views/partials`) and the route structure (the URLs, changes only with POST followed by a redirect).
- **Written by Claude Code:** most of the code inside that structure, the helper functions, the handling of cases we had missed, the error messages, and the tests.

## Log

| # | Date | Tool | Task | What we changed / approved | AI mistake and how it was fixed |
| --- | --- | --- | --- | --- | --- |
| 1 | 2026-12-13 | Claude Code | Advice on the stack | EJS was our deliberate choice: pages rendered on the server, no client framework, the same Express style as our homework, so every file stays easy to explain. Next.js was discussed and rejected | — |
| 2 | 2026-12-13 | Claude Code | Skeleton: Express app, `/healthz` and `/readyz`, PostgreSQL schema and startup migration, graceful shutdown, Dockerfile, compose file, CI pipeline | We approved the skeleton after lint, SAST and the unit tests passed | It silenced a lint rule on the Express error handler with an `eslint-disable` comment. The security lint runs with `--max-warnings 0` and reports that comment as unused, so the pipeline failed. Fixed by naming the parameter `_next` and allowing that pattern in `eslint.config.js` |
| 3 | 2026-12-14 | Claude Code | Dockerfile of the skeleton | We fixed the runtime image by hand: it now installs the Debian security updates and removes npm, npx and corepack, which the running app does not need (it starts with `node server.js`) | The Dockerfile it wrote left npm in the runtime image. The VibeHub image scan flagged the packages bundled with npm and blocked the first build (20261214.1). After our fix the next build passed with 0 findings |
| 4 | 2026-12-14 | Claude Code | Most of the feature code (FR-01 – FR-24) inside the file and route structure we designed: helper functions, handling of cases we had missed, error messages | Reviewed; every push runs the full pipeline (lint, tests with coverage, SAST, secret scan, dependency scan, Dockerfile lint, Docker build and smoke test) | — |
| 5 | 2026-12-14 | Claude Code | The unit and route tests (`test/`) | Reviewed; the status rules from the brief have one test each | — |

## How the AI output was checked

- GitHub Actions on every push: lint, unit tests with coverage, SAST, gitleaks, npm audit, hadolint, Docker build with a smoke test and an SBOM
- VibeHub build pipeline before every release: secret scan, SAST, dependency scan, image scan, SBOM and a build gate
- `npm test`: 163 tests; the status rules in `src/status.js` have one test per rule

# AI use log

Required by the course: which tool, for what task, what we changed or approved, and
at least one mistake the AI made and how it was fixed.

Rules we follow: we can explain every line, no keys or passwords in the chat or in
the repo, and AI-written code passes the same pipeline checks as any other code.

## Log

| # | Date | Tool | Task | What we changed / approved | AI mistake and how it was fixed |
| --- | --- | --- | --- | --- | --- |
| 1 | 2026-12-09 | ChatGPT | Read the course announcements and the project brief, summarise the requirements, guide the VibeHub account and project setup | We followed the setup steps ourselves; passwords and tokens were typed by us, never pasted into the chat | It proposed React + Tailwind + Vitest. We did not take that: the stack is Express + EJS + `node --test`, the same style as our homework, so every file stays easy to explain |
| 2 | 2026-12-09 | ChatGPT | GitHub repository and access token for VibeHub | We created the repository and the token ourselves | It first said a public repository needs no token; VibeHub requires one even for public repositories, so we had to create it. It also suggested a read-only token, while Claude Code recommended "Contents: Read and write" because VibeHub can push to the repository. The token we used has write access: VibeHub pushed its seed commit (`.vibehub/`, 62 files) with it |
| 3 | 2026-12-13 | Claude Code | Plan the project from our written specification and the course slides | We approved the plan and chose EJS after discussing Next.js as an alternative | Its first plan was to create a new local folder with `git init`; the group repository already existed on GitHub. Fixed by cloning that repository instead |
| 4 | 2026-12-13 | Claude Code | Explain how to connect the VibeHub MCP server | We will run the two commands ourselves | It first assumed a token in an `Authorization` header was needed. The VibeHub setup page shows browser login (`claude mcp login vibehub`) with no token. Corrected after reading the page |
| 5 | 2026-12-13 | Claude Code | VibeHub new-project wizard, "Services" step | We approved two changes: listening port 8080 and a linked PostgreSQL component (injects `DATABASE_URL`). Everything else stayed at the defaults | — |
| 6 | 2026-12-13 | Claude Code | Step 1 skeleton: Express app, `/healthz`, `/readyz`, PostgreSQL schema and startup migration, graceful shutdown, EJS pages, unit tests, Dockerfile, compose file, CI pipeline | Reviewed before commit: _to be filled in by the team_ | It silenced a lint rule with an `eslint-disable` comment on the Express error handler. Under the separate security lint (`--max-warnings 0`) that comment would be reported as unused and fail the pipeline. Fixed by naming the parameter `_next` and allowing that pattern in `eslint.config.js` |
| 7 | 2026-12-13 | Claude Code | Fill in and submit the VibeHub new-project wizard; read the seeded platform guide (`.vibehub/agent-bootstrap-cache.md`) and the Node sample | We pasted the GitHub token ourselves and approved the summary before it was sent for approval: port 8080, linked PostgreSQL, public URL on, login proxy and AI gateway off, default CPU and memory limits, seed files committed under `.vibehub/` | The seeded sample code made `npm run lint` and `npm run sast` fail, because ESLint also scanned `.vibehub/`. Fixed by ignoring that folder in both ESLint configs. Reading the platform rule about component restarts also showed a gap in its own step 1 code: the `pg` pool had no `error` listener, so a database restart could crash the app. Added the listener in `src/db.js` |

## How the AI output was checked (step 1)

- `npm run lint`, `npm run sast` and `npm test` (16 tests) pass
- Image built with Docker; the unit tests run inside the build
- App and PostgreSQL started with `docker compose`: `/healthz` 200, `/readyz` 200, 10 tables created, container runs as user `node`
- Database stopped: `/healthz` stays 200, `/readyz` turns 503; database started again: `/readyz` back to 200
- App restarted on the existing database: the migration ran again without errors
- `docker compose stop`: SIGTERM handled, process exited with code 0 in about 1 second
- hadolint and gitleaks report no findings

# Multi-stage build: only the "runtime" stage ends up in the final image.
# Base image is pinned to an exact version so every build uses the same one.
FROM node:24.22.0-trixie-slim AS base
WORKDIR /app

# Production dependencies only. package files are copied before the source so
# this layer is rebuilt only when the dependencies change.
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Runs the unit tests with the dev dependencies. A failing test fails the build.
FROM base AS test
COPY package.json package-lock.json ./
RUN npm ci
COPY app.js server.js ./
COPY src ./src
COPY views ./views
COPY public ./public
COPY test ./test
RUN npm test && touch /tmp/tests-passed

FROM base AS runtime
# Image-scan hardening. The running app only needs `node`:
#  - install the Debian security updates released after the base image was built
#  - remove npm, npx and corepack (their bundled packages are what the scan flags)
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
              /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ENV NODE_ENV=production \
    PORT=8080
COPY --from=deps /app/node_modules ./node_modules
# Copying this marker forces the test stage to run before the image is built.
COPY --from=test /tmp/tests-passed /tmp/tests-passed
# Files stay owned by root: the app runs as "node" and cannot change its own code.
COPY package.json app.js server.js ./
COPY src ./src
COPY views ./views
COPY public ./public
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server.js"]

// QualityFlow web app: requirements, sprints and tests in one place.
//
// createApp(db) builds the Express app. The database object is passed in by
// server.js, so the tests can pass a fake one instead (same idea as HW-3).
// The store (all SQL, src/store.js) is built from the database; tests can pass
// their own store as the second argument.
//
// Pages are rendered on the server with EJS templates from views/.
const path = require('node:path');
const express = require('express');
const createStore = require('./src/store');
const projectRoutes = require('./src/routes/projects');
const requirementRoutes = require('./src/routes/requirements');
const testCaseRoutes = require('./src/routes/test-cases');
const runRoutes = require('./src/routes/runs');
const sprintRoutes = require('./src/routes/sprints');
const { requirementStatusInfo, testResultInfo } = require('./src/status');
const { LIMITS } = require('./src/forms');

// Shown on the overview page. Defaults to the version in package.json.
const APP_VERSION = process.env.APP_VERSION ?? require('./package.json').version;

// Browser hardening headers. The CSP only allows our own files: no inline
// scripts, no CDNs. That is why all CSS and JS live in public/.
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};

// Times are stored in UTC. Pages show them in Turkish time, e.g. "14 Dec 2026, 16:05".
const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul',
});

// Clock time with seconds, shown under the sprint board ("Updated 16:05:42").
const CLOCK_FORMAT = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium', timeZone: 'Europe/Istanbul' });

function createApp(db, store = createStore(db)) {
  const app = express();
  app.disable('x-powered-by');
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  // app.locals is visible in every template: the inputs take their maxlength
  // from the same numbers the server checks against.
  app.locals.limits = LIMITS;
  // Helpers the templates call: label and colour of a status, and time format.
  app.locals.requirementStatusInfo = requirementStatusInfo;
  app.locals.testResultInfo = testResultInfo;
  app.locals.formatTime = (date) => TIME_FORMAT.format(date);
  app.locals.formatClock = (date) => CLOCK_FORMAT.format(date);

  // Health endpoints come first, before any middleware, so the platform's
  // probes never depend on sessions, body parsing or anything added later.

  // Liveness: the process is up. Always 200, does not touch the database.
  app.get('/healthz', (req, res) => {
    res.json({ status: 'ok' });
  });

  // Readiness: 200 only when the database is reachable and migrated.
  app.get('/readyz', async (req, res) => {
    try {
      await db.ping();
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'not ready' });
    }
  });

  app.use((req, res, next) => {
    res.set(SECURITY_HEADERS);
    next();
  });
  app.use(express.static(path.join(__dirname, 'public')));
  app.use(express.urlencoded({ extended: false }));

  app.get('/', async (req, res) => {
    // The home page shows whether the database is reachable; it must still
    // render when it is not.
    const databaseReady = await db.ping().then(() => true, () => false);
    res.render('home', { title: 'Overview', databaseReady, version: APP_VERSION });
  });

  app.use(projectRoutes(store));
  app.use(requirementRoutes(store));
  app.use(testCaseRoutes(store));
  app.use(runRoutes(store));
  app.use(sprintRoutes(store));

  // No route matched.
  app.use((req, res) => {
    res.status(404).render('error', {
      title: 'Page not found',
      message: 'The page you are looking for does not exist.',
    });
  });

  // Any error thrown in a route ends up here (Express 5 also forwards rejected
  // promises). Log the details on the server, show the user a generic message.
  // The unused _next parameter is required: four arguments mark an error handler.
  app.use((err, req, res, _next) => {
    console.error('request failed:', req.method, req.path, err.message);
    res.status(500).render('error', {
      title: 'Something went wrong',
      message: 'The server could not complete the request. Please try again.',
    });
  });

  return app;
}

module.exports = createApp;

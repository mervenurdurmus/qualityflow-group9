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

const APP_VERSION = process.env.APP_VERSION ?? require('./package.json').version;

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};

const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul',
});

function createApp(db, store = createStore(db)) {
  const app = express();
  app.disable('x-powered-by');
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.locals.limits = LIMITS;
  app.locals.version = APP_VERSION;
  app.locals.requirementStatusInfo = requirementStatusInfo;
  app.locals.testResultInfo = testResultInfo;
  app.locals.formatTime = (date) => TIME_FORMAT.format(date);

  app.get('/healthz', (req, res) => {
    res.json({ status: 'ok' });
  });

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

  app.get('/', (req, res) => {
    res.redirect('/projects');
  });

  app.use(projectRoutes(store));
  app.use(requirementRoutes(store));
  app.use(testCaseRoutes(store));
  app.use(runRoutes(store));
  app.use(sprintRoutes(store));

  app.use((req, res) => {
    res.status(404).render('error', {
      title: 'Page not found',
      message: 'The page you are looking for does not exist.',
    });
  });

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

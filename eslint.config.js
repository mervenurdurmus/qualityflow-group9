// Code-quality lint (pipeline stage 1): `npm run lint`.
// Security rules are in a separate config, eslint.sast.config.js (stage 3).
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  // .vibehub/ holds VibeHub's reference samples: not our code, never built.
  { ignores: ['node_modules/', 'coverage/', '.vibehub/'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'commonjs',
      globals: globals.node,
    },
    rules: {
      eqeqeq: 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      // Express recognises an error handler by its four parameters, so the
      // last one must exist even when unused: name it _next.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Scripts that run in the browser (served from public/).
    files: ['public/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: globals.browser,
    },
  },
];

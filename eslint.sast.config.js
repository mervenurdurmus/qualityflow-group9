// Static security analysis (pipeline stage 3): `npm run sast`.
// Runs only eslint-plugin-security: unsafe regular expressions, eval,
// child_process, non-literal file names, timing attacks and similar patterns.
// The script uses --max-warnings 0, so any finding fails the pipeline.
const security = require('eslint-plugin-security');

module.exports = [
  // .vibehub/ holds VibeHub's reference samples: not our code, never built.
  { ignores: ['node_modules/', 'coverage/', '.vibehub/'] },
  security.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'commonjs',
    },
  },
];

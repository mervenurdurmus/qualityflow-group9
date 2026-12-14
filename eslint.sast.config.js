const security = require('eslint-plugin-security');

module.exports = [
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

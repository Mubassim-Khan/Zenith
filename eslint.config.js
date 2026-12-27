// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Advice for React Compiler, which this app does not use: worth seeing, not worth stopping a release for.
    rules: Object.fromEntries(['immutability', 'use-memo', 'refs', 'purity', 'set-state-in-effect'].map((r) => [`react-hooks/${r}`, 'warn'])),
  },
]);

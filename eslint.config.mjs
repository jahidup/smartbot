import { createRequire } from 'module';
const require = createRequire(import.meta.url);

/** @type {import('eslint').Linter.Config} */
const config = [
  ...require('eslint-config-next').flatConfig ?? [],
  {
    ignores: ['node_modules/', '.next/', 'scripts/', 'test/'],
  },
  {
    rules: {
      'react/no-unescaped-entities': 'off',
    },
  },
];

export default config;

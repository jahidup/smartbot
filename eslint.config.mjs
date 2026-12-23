import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

/** @type {import('eslint').Linter.Config[]} */
const config = [
  ...compat.extends('next/core-web-vitals', 'next'),
  {
    ignores: ['node_modules/', '.next/', 'scripts/', 'test/', 'skills/', 'download/', 'upload/'],
  },
  {
    rules: {
      'react/no-unescaped-entities': 'off',
    },
  },
];

export default config;

const nextJest = require('next/jest');

const createJestConfig = nextJest({ dir: './' });

/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.test.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  // Set test env vars before any module (lib/config) is loaded.
  globalSetup: '<rootDir>/test/helpers/globalSetup.js',
  setupFiles: ['<rootDir>/test/helpers/env.js'],
  // mongodb-memory-server downloads a mongod binary; allow it.
  testTimeout: 60000,
};

module.exports = createJestConfig(config);

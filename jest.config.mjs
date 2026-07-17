import nextJest from 'next/jest.js';

// next/jest wires up the SWC transform, CSS/asset mocking, and .env loading.
const createJestConfig = nextJest({ dir: './' });

/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: ['<rootDir>/src/**/*.{test,spec}.{ts,tsx}'],
};

export default createJestConfig(config);

module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.test.json' }] },
  setupFiles: ['<rootDir>/tests/setupEnv.ts'],
  testTimeout: 30000,
  // The default (babel) coverage makes every test suite fail to load.
  coverageProvider: 'v8',
  collectCoverageFrom: ['src/**/*.ts'],
  // Paths from the repository root, where SonarQube looks for the files
  coverageReporters: [['lcovonly', { projectRoot: '..' }], 'text-summary'],
};

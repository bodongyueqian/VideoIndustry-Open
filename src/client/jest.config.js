/**
 * Jest 配置文件
 */

module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/handlers/**/*.test.js'],
  collectCoverageFrom: [
    'handlers/**/*.js',
    '!handlers/index.js',
    '!handlers/**/*.test.js',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  verbose: true,
};


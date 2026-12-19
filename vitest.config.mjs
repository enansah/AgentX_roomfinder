// npm test: the server tests in tests/. They never touch a real database: each test file swaps in a small fake one.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    environment: 'node',
    env: { NODE_ENV: 'test', DATABASE_URL: '', PAYSTACK_SECRET_KEY: 'sk_test_only_for_tests' },
  },
});

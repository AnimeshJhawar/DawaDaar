// Evaluations that write reports (and one that calls the live AI): kept out of `npm test`, run with `npm run eval:*`.
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['evals/**/*.eval.ts'], environment: 'node', testTimeout: 600_000 } });

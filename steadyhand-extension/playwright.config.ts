import { defineConfig } from '@playwright/test';

export default defineConfig({ testDir: 'tests', testMatch: '*.test.ts', timeout: 40_000, workers: 2, fullyParallel: true, reporter: 'list' });

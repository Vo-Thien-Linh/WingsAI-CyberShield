import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      'node:test': path.resolve(__dirname, './vitest-node-test-shim.js'),
    },
  },
  test: {
    include: ['src/**/*.spec.{js,jsx}', 'tests/**/*.test.{js,jsx}'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: './coverage',
      include: [
        'src/utils/**/*.{js,jsx}',
        'src/components/DeletePostModal.jsx',
        'src/components/CreateGroupModal.jsx',
      ],
      exclude: [
        'src/utils/i18n.js',
        'src/utils/__tests__/**',
        'src/utils/exportUtils.js',
        'src/utils/faceFilterLogic.js',
        'src/utils/soundUtil.js',
        'src/utils/meshCallManager.js',
        'src/utils/moderationNoticeLogic.js',
      ],
      thresholds: {
        lines: 90,
        statements: 90,
        functions: 90,
      },
    },
  },
});

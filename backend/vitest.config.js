import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      'node:test': fileURLToPath(new URL('./vitest-node-test-shim.js', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: [
        'src/repositories/memoryStore.js',
        'src/repositories/postVisibility.js',
        'src/services/imageModerationRealtimeEvents.js',
        'src/services/imageModerationResponse.js',
        'src/services/imageModerationReviewService.js',
        'src/services/imageModerationState.js',
        'src/services/moderationNotificationText.js',
        'src/services/reactionTypes.js',
        'src/services/realtimeService.js',
        'src/services/reportDismissal.js',
        'src/services/sanctionService.js',
        'src/utils/cloudinaryCleanupTicket.js',
        'src/utils/friendshipStatus.js',
        'src/utils/moderationHarmonizer.js',
        'src/utils/privacyMask.js',
        'src/utils/rbac.js',
      ],
      thresholds: {
        lines: 90,
        statements: 90,
        functions: 90,
      },
    },
  },
});

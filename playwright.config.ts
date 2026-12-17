import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TEST_PASSWORD, TEST_USERNAME } from './e2e/credentials.ts'

const dataDir = mkdtempSync(join(tmpdir(), 'job-app-e2e-'))

export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://localhost:5173' },
  // Never reuse a running server: it may be another checkout's (the
  // autopilot's worktree, or the main one), so tests would pass against code
  // that isn't this branch's. A taken port fails loudly instead.
  webServer: [
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: false,
    },
    {
      command: 'npm run seed && node server/index.ts',
      url: 'http://localhost:3001/api/applications',
      reuseExistingServer: false,
      env: {
        DB_PATH: join(dataDir, 'app.db'),
        UPLOADS_DIR: join(dataDir, 'uploads'),
        // Small enough that the e2e specs can page a list they can build by hand.
        PAGE_SIZE: '3',
        SEED_USERNAME: TEST_USERNAME,
        SEED_PASSWORD: TEST_PASSWORD,
        // The run panel spawns these stubs instead of the real agent commands.
        AGENT_RUNNER_ROOT: join(import.meta.dirname, 'e2e/fixtures/runner'),
      },
    },
  ],
})

/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
  test: {
    environment: 'jsdom',
    // One zone with summer time, so local-time tests don't depend on the machine's.
    env: { TZ: 'Europe/Helsinki' },
    setupFiles: ['./src/test/setupTests.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts', 'mcp/**/*.test.ts', 'agent/**/*.test.ts'],
  },
})

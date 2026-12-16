import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { createServer as createHttpServer } from 'node:http'
import type { Server } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import type { AddressInfo } from 'node:net'
import { openDatabase } from './db/index.ts'
import { createApp } from './app.ts'
import { createRunnerSpawner, REPO_ROOT } from './lib/agentRunner.ts'
import { closeInterruptedRuns } from './lib/agentRuns.ts'
import { parseListenHosts, parseLogLevel, parsePageSize, parseTls } from './lib/config.ts'
import { createLogger } from './lib/logger.ts'

const dbPath = process.env.DB_PATH
const uploadsDir = process.env.UPLOADS_DIR
if (!dbPath || !uploadsDir) {
  console.error('DB_PATH and UPLOADS_DIR must both be set (see .env.example)')
  process.exit(2)
}

function readOrExit<T>(read: () => T): T {
  try {
    return read()
  } catch (error) {
    console.error((error as Error).message)
    process.exit(2)
  }
}

const pageSize = readOrExit(() => parsePageSize(process.env.PAGE_SIZE))
const logLevel = readOrExit(() => parseLogLevel(process.env.LOG_LEVEL))
const tls = readOrExit(() => parseTls(process.env.TLS_CERT, process.env.TLS_KEY))
const hosts = readOrExit(() => parseListenHosts(process.env.LISTEN_HOSTS))
const logger = createLogger(logLevel)

const staticDir = join(import.meta.dirname, '../dist')
const port = process.env.PORT === undefined ? 3001 : Number(process.env.PORT)

const db = openDatabase(dbPath)
const interrupted = closeInterruptedRuns(db)
if (interrupted > 0) logger.info('interrupted agent runs closed', { count: interrupted })

// AGENT_RUNNER_ROOT is for tests: e2e points it at stub commands.
const runner = createRunnerSpawner(spawn, process.env.AGENT_RUNNER_ROOT || REPO_ROOT, process.env)
const app = createApp(db, uploadsDir, {
  staticDir,
  pageSize,
  logger,
  secureCookies: tls !== undefined,
  runner,
})

function createServer(): Server {
  if (!tls) return createHttpServer(app)
  // createServer rejects a readable file that isn't a valid PEM, or a
  // mismatched cert and key; readOrExit makes that one stderr line too.
  return readOrExit(() => createHttpsServer(tls, app))
}

// No host means all interfaces. A bind failure on any address exits 2, which
// also closes the servers that have already bound.
function listenOn(host: string | undefined) {
  const server = createServer()
  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error(`could not listen on ${host ?? 'all interfaces'}:${port} (${error.code})`)
    process.exit(2)
  })
  server.listen(port, host, () => {
    const bound = server.address() as AddressInfo
    logger.info('api listening', {
      host: bound.address,
      port: bound.port,
      logLevel,
      db: dbPath,
      uploads: uploadsDir,
      pageSize,
      tls: tls !== undefined,
    })
  })
}

for (const host of hosts ?? [undefined]) listenOn(host)

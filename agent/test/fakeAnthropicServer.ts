import { createServer } from 'node:http'
import { message, text } from './fakeAnthropic.ts'

export interface FakeAnthropicServer {
  url: string
  requests: number
  close: () => Promise<void>
}

const price = { inputPerMTok: 1, outputPerMTok: 1, cacheWritePerMTok: 1, cacheReadPerMTok: 1 }

// The config's api.prices for the two default models.
export const DEFAULT_MODEL_PRICES = { 'claude-haiku-5-5': price, 'claude-sonnet-5-5': price }

// The Messages API for a command run as a process, which finds it through
// ANTHROPIC_BASE_URL. Every message is answered with {}.
export async function startFakeAnthropicServer(): Promise<FakeAnthropicServer> {
  const server = createServer((req, res) => {
    req.resume()
    const known = req.method === 'POST' && req.url === '/v1/messages'
    if (known) fake.requests += 1
    const body = known ? message('end_turn', [text('{}')]) : {}
    res.writeHead(known ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  const fake: FakeAnthropicServer = {
    url: `http://127.0.0.1:${port}`,
    requests: 0,
    close: () => {
      server.closeAllConnections()
      return new Promise((resolve) => server.close(() => resolve()))
    },
  }
  return fake
}

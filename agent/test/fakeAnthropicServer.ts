import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type Anthropic from '@anthropic-ai/sdk'
import { message, text } from './fakeAnthropic.ts'
import { readJson, sendJson } from './fakeHttp.ts'

export type MessageRequest = Anthropic.MessageCreateParamsNonStreaming

export interface FakeAnthropicServer {
  url: string
  requests: number
  // The body of every message request, in order.
  bodies: MessageRequest[]
  close: () => Promise<void>
}

const price = { inputPerMTok: 1, outputPerMTok: 1, cacheWritePerMTok: 1, cacheReadPerMTok: 1 }

// The config's api.prices for the two default models.
export const DEFAULT_MODEL_PRICES = { 'claude-haiku-5-5': price, 'claude-sonnet-5-5': price }

// The Messages API for a command run as a process, which finds it through
// ANTHROPIC_BASE_URL. Every message is answered with what `answer` makes of the
// request, as JSON, or with {}.
export async function startFakeAnthropicServer(
  answer: (request: MessageRequest) => unknown = () => ({}),
): Promise<FakeAnthropicServer> {
  async function answerMessage(req: IncomingMessage, res: ServerResponse): Promise<void> {
    fake.requests += 1
    const request = (await readJson(req)) as unknown as MessageRequest
    fake.bodies.push(request)
    sendJson(res, 200, message('end_turn', [text(JSON.stringify(answer(request)))]))
  }
  const server = createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/v1/messages') return void answerMessage(req, res)
    req.resume()
    sendJson(res, 404, {})
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  const fake: FakeAnthropicServer = {
    url: `http://127.0.0.1:${port}`,
    requests: 0,
    bodies: [],
    close: () => {
      server.closeAllConnections()
      return new Promise((resolve) => server.close(() => resolve()))
    },
  }
  return fake
}

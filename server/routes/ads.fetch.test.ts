// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { get, ingest, moved, otherCookie, post, readAd, readyAd, transition, withAdsApi } from '../test/adsApi.ts'
import type { Ad, AdSummary } from '../types.ts'

withAdsApi()

async function waiting(): Promise<Ad> {
  const ad = await ingest({ sourceMode: 'handover' })
  return moved(ad.id, { to: 'awaiting_handover' })
}

function prescreen(id: number, body: unknown, sessionCookie?: string): Promise<Response> {
  return post(`/ads/${id}/prescreen`, body, sessionCookie)
}

const PROMISING = { verdict: 'promising', reason: 'The title names test automation.' }

test('the old fetch-request path is a 404', async () => {
  const ad = await waiting()

  expect((await post(`/ads/${ad.id}/fetch-request`, undefined)).status).toBe(404)
})

test("an ad's answers carry no fetchRequestedAt", async () => {
  const ingested = await ingest()
  const listed = (await (await get('/ads')).json()) as AdSummary[]

  expect(ingested).not.toHaveProperty('fetchRequestedAt')
  expect(await readAd(ingested.id)).not.toHaveProperty('fetchRequestedAt')
  expect(listed.map((ad) => ad.id)).toEqual([ingested.id])
  expect(listed[0]).not.toHaveProperty('fetchRequestedAt')
})

describe('pre-screen', () => {
  test('stores the verdict on a waiting ad', async () => {
    const ad = await waiting()

    const res = await prescreen(ad.id, PROMISING)

    expect(res.status).toBe(200)
    const result = (await res.json()) as Ad
    expect(result.prescreen).toEqual(PROMISING)
    expect(result.state).toBe('awaiting_handover')
  })

  test('stores the verdict on a new automatic ad', async () => {
    const ad = await ingest()

    const res = await prescreen(ad.id, PROMISING)

    expect(res.status).toBe(200)
    const result = (await res.json()) as Ad
    expect(result.prescreen).toEqual(PROMISING)
    expect(result.state).toBe('new')
  })

  test('from another state is 409', async () => {
    const ad = await readyAd({ sourceMode: 'handover' })

    expect((await prescreen(ad.id, PROMISING)).status).toBe(409)
  })

  test.each([
    ['a bad verdict', { verdict: 'unsure', reason: 'Why.' }],
    ['no reason', { verdict: 'promising' }],
    ['an empty reason', { verdict: 'promising', reason: ' ' }],
    ['an over-long reason', { verdict: 'promising', reason: 'x'.repeat(301) }],
  ])('%s is 400', async (_name, body) => {
    const ad = await waiting()

    expect((await prescreen(ad.id, body)).status).toBe(400)
  })

  test('a reason of 300 characters is accepted', async () => {
    const ad = await waiting()

    expect((await prescreen(ad.id, { verdict: 'not_promising', reason: 'x'.repeat(300) })).status).toBe(200)
  })

  test("another user's ad is 404", async () => {
    const ad = await waiting()

    expect((await prescreen(ad.id, PROMISING, otherCookie)).status).toBe(404)
  })
})

describe('fetch failures from awaiting_handover', () => {
  test('a gone ad moves to failed with its error', async () => {
    const ad = await waiting()

    const result = await moved(ad.id, { to: 'failed', error: 'gone' })

    expect(result.state).toBe('failed')
    expect(result.lastError).toBe('gone')
  })

  test('an attempt keeps the ad waiting, and the third fails it', async () => {
    const ad = await waiting()

    const first = await moved(ad.id, { to: 'awaiting_handover', error: 'network' })
    expect(first.state).toBe('awaiting_handover')
    expect(first.attempts).toBe(1)
    await moved(ad.id, { to: 'awaiting_handover', error: 'network' })
    const third = await moved(ad.id, { to: 'awaiting_handover', error: 'network' })

    expect(third.state).toBe('failed')
    expect(third.lastError).toBe('network')
  })

  test('a same-state request with no error is still 409', async () => {
    const ad = await waiting()

    expect((await transition(ad.id, { to: 'awaiting_handover' })).status).toBe(409)
  })
})

describe('what a hand-over ad keeps', () => {
  test('dismissing keeps the title, company and reason', async () => {
    const ad = await waiting()
    await prescreen(ad.id, PROMISING)

    const result = await moved(ad.id, { to: 'dismissed' })

    expect(result.prescreen).toEqual(PROMISING)
    expect(result.title).toBe(ad.title)
    expect(result.company).toBe(ad.company)
  })

  test('reporting a failed ad keeps its title, company and reason', async () => {
    const ad = await waiting()
    await prescreen(ad.id, PROMISING)
    await moved(ad.id, { to: 'failed', error: 'gone' })

    await post('/ads/reported', { ids: [ad.id] })

    const result = await readAd(ad.id)
    expect(result.prescreen).toEqual(PROMISING)
    expect(result.title).toBe(ad.title)
    expect(result.company).toBe(ad.company)
    expect(result.body).toBeNull()
  })
})

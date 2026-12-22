// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest'
import { UNREACHABLE_URL } from '../../test/fakeOllama.ts'
import { startFakeJobApp } from '../../test/fakeJobApp.ts'
import { fakeAd } from '../../test/fakeJobAppAds.ts'
import type { FakeJobApp } from '../../test/fakeJobApp.ts'
import { createJobAppClient } from './jobApp.ts'
import type { DraftUpload } from './jobApp.ts'

let fake: FakeJobApp

beforeEach(async () => {
  fake = await startFakeJobApp([
    { id: 3, originalName: 'letter.md', content: 'Dear team', pending: true },
    { id: 4, originalName: 'cv.md', content: 'CV', pending: false },
  ])
})

afterEach(async () => {
  await fake.close()
})

function client(overrides: { baseUrl?: string; password?: string } = {}) {
  return createJobAppClient({
    baseUrl: fake.url,
    username: fake.username,
    password: fake.password,
    envPath: '/home/u/.config/job-agent/env',
    ...overrides,
  })
}

test('lists the pending attachments, downloads one and clears its flag', async () => {
  const jobApp = client()

  expect(await jobApp.listPendingSync()).toEqual([{ id: 3, storedName: '3.bin', originalName: 'letter.md' }])
  expect(new TextDecoder().decode(await jobApp.downloadAttachment(3))).toBe('Dear team')
  expect(await jobApp.clearProfileSync(3, '3.bin')).toBe(true)

  expect(fake.flagCalls).toEqual([{ id: 3, pending: false, storedName: '3.bin' }])
  expect(fake.attachments[0].pending).toBe(false)
  expect(fake.logins).toBe(1)
})

test('an expired session logs in again once and retries', async () => {
  const jobApp = client()
  await jobApp.listPendingSync()
  fake.expireSession()

  expect(await jobApp.listPendingSync()).toHaveLength(1)
  expect(fake.logins).toBe(2)
})

test('a rejected login names the env file, not the password', async () => {
  const failing = client({ password: 'wrong-secret' }).listPendingSync()

  await expect(failing).rejects.toMatchObject({
    exitCode: 1,
    message: 'job-app login failed: check JOBAPP_USERNAME and JOBAPP_PASSWORD in /home/u/.config/job-agent/env',
  })
})

test('an unreachable job-app names its URL', async () => {
  await expect(client({ baseUrl: UNREACHABLE_URL }).listPendingSync()).rejects.toMatchObject({
    exitCode: 1,
    message: `cannot reach job-app at ${UNREACHABLE_URL}`,
  })
})

test('an unreachable job-app names the cause code when there is one', async () => {
  const closed = await startFakeJobApp([])
  await closed.close()

  await expect(client({ baseUrl: closed.url }).listPendingSync()).rejects.toMatchObject({
    exitCode: 1,
    message: `cannot reach job-app at ${closed.url} (ECONNREFUSED)`,
  })
})

test('a failing response passes the API error through', async () => {
  fake.failure = 'status'

  await expect(client().listPendingSync()).rejects.toMatchObject({
    exitCode: 1,
    message: 'job-app GET /api/attachments/pending-sync: 500 internal server error',
  })
})

test('clearing an attachment replaced since listing answers false and keeps the mark', async () => {
  fake.attachments[0].storedName = 'replaced.bin'

  expect(await client().clearProfileSync(3, '3.bin')).toBe(false)
  expect(fake.attachments[0].pending).toBe(true)
})

test('an unknown attachment is a 404 naming the request', async () => {
  await expect(client().clearProfileSync(99, '99.bin')).rejects.toMatchObject({
    exitCode: 1,
    message: 'job-app PUT /api/attachments/99/profile-sync: 404 not found',
  })
})

test('lists ads by state, reads one with its body and transitions it', async () => {
  fake.ads.push(fakeAd({ id: 1, state: 'ready', body: 'Full text' }), fakeAd({ id: 2, state: 'new' }))
  const jobApp = client()

  expect((await jobApp.listAds('ready')).map((ad) => ad.id)).toEqual([1])
  expect((await jobApp.getAd(1)).body).toBe('Full text')
  const moved = await jobApp.transitionAd(1, { to: 'ready', error: 'timeout' })

  expect(moved).toMatchObject({ id: 1, state: 'ready', attempts: 1 })
  expect(fake.transitions).toEqual([{ id: 1, to: 'ready', error: 'timeout' }])
})

test('lists every ad and stores a pre-screen', async () => {
  fake.ads.push(
    fakeAd({ id: 1, state: 'awaiting_handover', sourceMode: 'handover' }),
    fakeAd({ id: 2, state: 'dismissed', fetchRequestedAt: '2026-11-20 09:00:00' }),
  )
  const jobApp = client()

  expect((await jobApp.listAllAds()).map((ad) => [ad.id, ad.fetchRequestedAt])).toEqual([
    [2, '2026-11-20 09:00:00'],
    [1, null],
  ])
  const prescreen = { verdict: 'promising' as const, reason: 'Fits.' }
  expect(await jobApp.setPrescreen(1, prescreen)).toMatchObject({ id: 1, prescreen })
  expect(fake.prescreens).toEqual([{ id: 1, prescreen }])
})

test('a refused pre-screen is a CliError naming the request', async () => {
  fake.ads.push(fakeAd({ id: 1, state: 'ready' }))

  await expect(client().setPrescreen(1, { verdict: 'promising', reason: 'Fits.' })).rejects.toMatchObject({
    exitCode: 1,
    message: 'job-app POST /api/ads/1/prescreen: 409 an ad cannot be pre-screened from ready',
  })
})

test('an ad list that is not a list is a bad response', async () => {
  fake.failure = 'malformed'

  await expect(client().listAds('new')).rejects.toMatchObject({
    exitCode: 1,
    message: 'job-app GET /api/ads?state=new: bad response',
  })
})

test('an unknown ad passes the 404 through', async () => {
  await expect(client().getAd(99)).rejects.toMatchObject({
    exitCode: 1,
    message: 'job-app GET /api/ads/99: 404 ad not found',
  })
})

const upload: DraftUpload = {
  company: 'Ääkkönen Oy',
  role: 'Test Lead',
  deadline: '2026-12-01',
  link: 'https://jobs.example/1',
  notes: 'Fits.\n\nq1: Why?',
  files: {
    coverLetter: { name: 'T_Hakemus_Ääkkönen_Oy_FI.md', text: 'Hei [[ASK:q1]]' },
    cv: { name: 'T_CV_Ääkkönen_Oy_FI.md', text: 'CV' },
    ad: { name: 'Ääkkönen_Oy_Test_Lead_ilmoitus.md', text: 'Ad' },
  },
}

test('draftAd sends the fields and the three files as multipart', async () => {
  fake.ads.push(fakeAd({ id: 1, state: 'suitable', body: 'Ad' }))

  expect(await client().draftAd(1, upload)).toEqual({ applicationId: 101 })

  const { files, ...fields } = upload
  const type = 'text/markdown; charset=utf-8'
  const sent = {
    coverLetter: { ...files.coverLetter, type },
    cv: { ...files.cv, type },
    ad: { ...files.ad, type },
  }
  expect(fake.drafts).toEqual([{ id: 1, fields, files: sent }])
})

test('a draft the server refuses is a CliError naming the request', async () => {
  fake.ads.push(fakeAd({ id: 1, state: 'drafted' }))

  await expect(client().draftAd(1, upload)).rejects.toMatchObject({
    exitCode: 1,
    message: 'job-app POST /api/ads/1/draft: 409 an ad cannot be drafted from drafted',
  })
})

test('ingests an ad: 201 is new, a repeat of its key is 200 and the existing ad', async () => {
  const jobApp = client()
  const input = { source: 'src', sourceMode: 'automatic' as const, externalId: 'A1', url: 'https://jobs.example/A1', title: 'Tester' }

  const first = await jobApp.ingestAd(input)
  const again = await jobApp.ingestAd({ ...input, title: 'Changed' })

  expect(first).toMatchObject({ created: true, ad: { source: 'src', externalId: 'A1', title: 'Tester', state: 'new' } })
  expect(again).toEqual({ created: false, ad: first.ad })
  expect(fake.ads).toHaveLength(1)
})

test('a failed ingest is an exit-1 error naming the route', async () => {
  fake.ingestFailsFor = 'A1'

  await expect(
    client().ingestAd({ source: 'src', sourceMode: 'handover', externalId: 'A1', url: 'https://jobs.example/A1', title: 'T' }),
  ).rejects.toMatchObject({ exitCode: 1, message: 'job-app POST /api/ads: 500 internal server error' })
})

test('a ready transition carries the body, company and deadline', async () => {
  fake.ads.push(fakeAd({ id: 1, company: '' }))

  await client().storeAdText(1, { body: 'Text', company: 'Page Oy', deadline: '2026-12-31' })

  expect(fake.transitions).toEqual([{ id: 1, to: 'ready', body: 'Text', company: 'Page Oy', deadline: '2026-12-31' }])
  expect(fake.ads[0]).toMatchObject({ state: 'ready', body: 'Text', company: 'Page Oy', deadline: '2026-12-31' })
})

test('a text the API refuses as too large is too_large, and the ad stays', async () => {
  fake.ads.push(fakeAd({ id: 1 }))
  fake.textTooLargeFor = 1

  expect(await client().storeAdText(1, { body: 'Text' })).toBe('too_large')
  expect(fake.ads[0]).toMatchObject({ state: 'new', attempts: 0, body: null })
})

test('any other refusal of a text is a CliError naming the request', async () => {
  fake.ads.push(fakeAd({ id: 1 }))
  fake.transitionFailsFor = 1

  await expect(client().storeAdText(1, { body: 'Text' })).rejects.toMatchObject({
    exitCode: 1,
    message: 'job-app POST /api/ads/1/transition: 500 internal server error',
  })
})

test('marks ads reported', async () => {
  fake.ads.push(fakeAd({ id: 1, state: 'drafted' }), fakeAd({ id: 2, state: 'failed' }))

  await client().markReported([1])

  expect(fake.ads.map((ad) => ad.reportedAt)).toEqual(['2026-12-01 20:00:00', null])
})

test('a failing reported call passes the API error through', async () => {
  fake.failure = 'reported'

  await expect(client().markReported([1])).rejects.toMatchObject({
    exitCode: 1,
    message: 'job-app POST /api/ads/reported: 500 internal server error',
  })
})

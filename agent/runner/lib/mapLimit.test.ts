// @vitest-environment node
import { expect, test } from 'vitest'
import { mapLimit } from './mapLimit.ts'

test('mapLimit keeps input order', async () => {
  const delays = [30, 10, 20]

  const results = await mapLimit(delays, { limit: 2 }, (ms) => new Promise<number>((resolve) => setTimeout(() => resolve(ms), ms)))

  expect(results).toEqual([30, 10, 20])
})

test('mapLimit starts no item once canStart turns false', async () => {
  const started: number[] = []

  const results = await mapLimit([1, 2, 3, 4], { limit: 1, canStart: () => started.length < 2 }, async (item) => {
    started.push(item)
    return item * 10
  })

  expect(results).toEqual([10, 20])
  expect(started).toEqual([1, 2])
})

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

test('once an item throws, no further item starts and the started ones end first', async () => {
  const started: number[] = []
  const ended: number[] = []

  const run = mapLimit([1, 2, 3, 4], { limit: 2 }, async (item) => {
    started.push(item)
    if (item === 1) throw new Error('item 1 failed')
    await wait(20)
    ended.push(item)
  })

  await expect(run).rejects.toThrow('item 1 failed')
  expect(started).toEqual([1, 2])
  expect(ended).toEqual([2])
})

test('the error thrown first is the one reported', async () => {
  const ended: number[] = []

  const run = mapLimit([1, 2, 3], { limit: 3 }, async (item) => {
    if (item === 2) throw new Error('item 2 failed')
    await wait(item * 20)
    if (item === 1) throw new Error('item 1 failed')
    ended.push(item)
  })

  await expect(run).rejects.toThrow('item 2 failed')
  expect(ended).toEqual([3])
})

test('a canStart that throws waits for the started items too', async () => {
  const started: number[] = []
  const ended: number[] = []
  let asks = 0
  const canStart = () => {
    asks++
    if (asks === 3) throw new Error('cannot read the ledger')
    return true
  }

  const run = mapLimit([1, 2, 3], { limit: 2, canStart }, async (item) => {
    started.push(item)
    if (item === 2) await wait(20)
    ended.push(item)
  })

  await expect(run).rejects.toThrow('cannot read the ledger')
  expect(started).toEqual([1, 2])
  expect(ended).toEqual([1, 2])
})

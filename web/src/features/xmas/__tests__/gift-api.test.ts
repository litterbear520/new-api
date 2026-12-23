/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { claimGift, loadGift, parseGift, settled } from '../gift/api'

const OPEN = { amount: 88, days: 30, plan_id: 4, state: 'open', ends_at: 9 }
const CLAIMED = { ...OPEN, state: 'claimed', expires_at: 1_800_000_000 }

const reply = (status: number, data: unknown) =>
  ({ status, data }) as Awaited<ReturnType<typeof api.get>>

beforeEach(() => window.localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('parseGift', () => {
  test('reads an open and a claimed gift', () => {
    expect(parseGift({ gift: OPEN })).toEqual({
      amount: 88,
      days: 30,
      state: 'open',
      expiresAt: null,
    })
    expect(parseGift({ gift: CLAIMED })?.expiresAt).toBe(1_800_000_000)
  })

  test('takes nothing else for a gift', () => {
    for (const body of [
      null,
      '<!doctype html>',
      {},
      { gift: null },
      { gift: { ...OPEN, state: 'closed' } },
      { gift: { ...OPEN, amount: 0 } },
      { gift: { ...OPEN, days: 'x' } },
    ]) {
      expect(parseGift(body)).toBeNull()
    }
  })
})

describe('loadGift', () => {
  test('returns the waiting gift and asks again next time', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue(reply(200, { gift: OPEN }))
    expect((await loadGift(7))?.state).toBe('open')
    expect(get).toHaveBeenCalledWith(
      '/pay/xmas',
      expect.objectContaining({ skipErrorHandler: true, skipAuthRefresh: true })
    )
    expect(settled(7)).toBe(false)
    await loadGift(7)
    expect(get).toHaveBeenCalledTimes(2)
  })

  test('remembers a claimed gift for good, per account', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue(reply(200, { gift: CLAIMED }))
    expect(await loadGift(7)).toBeNull()
    expect(await loadGift(7)).toBeNull()
    expect(get).toHaveBeenCalledTimes(1)
    expect(settled(7, Date.now() + 40 * 86400_000)).toBe(true)
    expect(settled(8)).toBe(false)
  })

  test('remembers "no gift" for half a day only', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue(reply(200, { gift: null }))
    expect(await loadGift(7)).toBeNull()
    await loadGift(7)
    expect(get).toHaveBeenCalledTimes(1)
    expect(settled(7, Date.now() + 11 * 3600_000)).toBe(true)
    expect(settled(7, Date.now() + 13 * 3600_000)).toBe(false)
  })

  test('an answer that is not pay-bridge saying so is no answer', async () => {
    const get = vi.spyOn(api, 'get')
    for (const answer of [
      reply(401, { gift: null, message: 'unauthorized' }),
      reply(502, { gift: null, message: 'unavailable' }),
      reply(404, 'not found'),
      reply(200, '<!doctype html><title>小熊API</title>'),
      reply(200, { success: true }),
    ]) {
      get.mockResolvedValueOnce(answer)
      await expect(loadGift(7)).rejects.toThrow()
      expect(settled(7)).toBe(false)
    }
    get.mockRejectedValueOnce(new Error('offline'))
    await expect(loadGift(7)).rejects.toThrow('offline')
    expect(settled(7)).toBe(false)
  })

  test('a gift it cannot read is not remembered as "no gift"', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValueOnce(
        reply(200, { gift: { state: 'open', amount: 88 } })
      )
      .mockResolvedValue(reply(200, { gift: OPEN }))
    await expect(loadGift(7)).rejects.toThrow()
    expect(settled(7)).toBe(false)
    expect((await loadGift(7))?.state).toBe('open')
    expect(get).toHaveBeenCalledTimes(2)
  })

  test('an answer from before a claim in another tab does not reopen it', async () => {
    vi.spyOn(api, 'get').mockImplementation(async () => {
      // the other tab finishes its claim while this request is on its way
      window.localStorage.setItem(
        'xmas26:gift:7',
        JSON.stringify({ state: 'claimed', at: Date.now() })
      )
      return reply(200, { gift: OPEN })
    })
    expect(await loadGift(7)).toBeNull()
  })

  test('does not wait for ever on a hung connection', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue(reply(200, { gift: OPEN }))
    const post = vi.spyOn(api, 'post').mockResolvedValue(reply(502, {}))
    await loadGift(7)
    await claimGift(7)
    expect(get.mock.calls[0][1]?.timeout).toBe(15_000)
    expect(post.mock.calls[0][2]?.timeout).toBe(15_000)
  })
})

describe('claimGift', () => {
  test('a first and a repeated claim both end as claimed', async () => {
    const post = vi.spyOn(api, 'post')
    for (const result of ['claimed', 'already']) {
      window.localStorage.clear()
      post.mockResolvedValueOnce(reply(200, { result, gift: CLAIMED }))
      expect(await claimGift(7)).toEqual({
        kind: 'claimed',
        gift: {
          amount: 88,
          days: 30,
          state: 'claimed',
          expiresAt: 1_800_000_000,
        },
      })
      expect(settled(7)).toBe(true)
    }
    expect(post).toHaveBeenCalledWith(
      '/pay/xmas/claim',
      undefined,
      expect.objectContaining({ skipErrorHandler: true })
    )
  })

  test('a 401 is left to the session refresh, other statuses are read', () => {
    vi.spyOn(api, 'post').mockResolvedValue(reply(502, {}))
    return claimGift(7).then(() => {
      const config = vi.mocked(api.post).mock.calls[0][2]
      expect(config?.validateStatus?.(401)).toBe(false)
      expect(config?.validateStatus?.(409)).toBe(true)
      expect(config?.validateStatus?.(502)).toBe(true)
    })
  })

  test('closed is final, anything else may be tried again', async () => {
    const post = vi.spyOn(api, 'post')
    post.mockResolvedValueOnce(reply(409, { result: 'closed', gift: null }))
    expect(await claimGift(7)).toEqual({ kind: 'closed' })
    expect(settled(7)).toBe(true)

    window.localStorage.clear()
    for (const answer of [
      reply(502, { result: 'unavailable', gift: null }),
      reply(200, { result: 'claimed', gift: null }),
      reply(200, '<!doctype html>'),
      reply(404, 'not found'),
    ]) {
      post.mockResolvedValueOnce(answer)
      expect(await claimGift(7)).toEqual({ kind: 'failed' })
      expect(settled(7)).toBe(false)
    }
    post.mockRejectedValueOnce(new Error('offline'))
    expect(await claimGift(7)).toEqual({ kind: 'failed' })
  })
})

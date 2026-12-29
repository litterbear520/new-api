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
import { afterEach, describe, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import {
  CLAIM_END,
  claimEnd,
  loadWrapped,
  openShop,
  parseState,
  pickAugment,
  Refused,
  refreshRound,
  toRound,
} from '../api'
import { makeWire } from './fixture'

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

const ROUND = {
  tier: 'prismatic',
  offers: ['dice', 'egg', 'lux'],
  refreshed: false,
  pick: null,
  coin: null,
}

afterEach(() => {
  vi.mocked(api.post).mockReset()
  vi.mocked(api.get).mockReset()
})

describe('parseState', () => {
  test('a feature switched off reads as nothing to offer, and as off', () => {
    const state = parseState({ wrapped: null })
    expect(state.eligible).toBe(false)
    expect(state.round).toBeNull()
    expect(state.off).toBe(true)
  })

  test('pay-bridge tier names become the scene tiers and a spent refresh is 0', () => {
    const state = parseState(
      makeWire({
        round: {
          ...ROUND,
          tier: 'gold',
          offers: ['dd', 'bet', 'tree'],
          refreshed: true,
        },
      })
    )
    expect(state.round).toMatchObject({
      tier: 'g',
      offer: ['dd', 'bet', 'tree'],
      refreshes_left: 0,
    })
  })

  test('an answer without the wrapped key is not an answer', () => {
    expect(() => parseState({ gift: null })).toThrow()
  })

  test('a round with an offer this page does not know is refused', () => {
    expect(() =>
      parseState(
        makeWire({ round: { ...ROUND, offers: ['dice', 'egg', 'moon'] } })
      )
    ).toThrow()
  })

  test('the 对冲基金 card reads its terms from pay-bridge, and none from an older one', () => {
    const terms = { mult: 10, cap: 500, min_pay: 50, bonus_days: 180, days: 14 }
    expect(parseState(makeWire({ hedge_terms: terms })).hedge_terms).toEqual({
      mult: 10,
      cap_usd: 500,
      min_pay: 50,
      bonus_days: 180,
      days: 14,
    })
    expect(parseState(makeWire({})).hedge_terms).toBeNull()
    expect(
      parseState(makeWire({ hedge_terms: { ...terms, cap: 0 } })).hedge_terms
    ).toBeNull()
  })

  test('eligible without a report is not offered', () => {
    expect(parseState(makeWire({ report: null })).eligible).toBe(false)
  })
})

describe('toRound', () => {
  test('the first dice roll comes from the payouts, never from the page', () => {
    const round = toRound({ ...ROUND, pick: 'dice' }, [
      { kind: 'dice', seq: 1, dice: null, amount: null, state: 'scheduled' },
      { kind: 'dice', seq: 0, dice: [6, 2, 3, 5], amount: 32, state: 'done' },
    ])
    expect(round?.dice).toEqual([6, 2, 3, 5])
  })

  test('a dice pick without its stored roll is not shown', () => {
    expect(toRound({ ...ROUND, pick: 'dice' }, [])).toBeNull()
  })

  test('the DD shop keeps its days to open, and its rebate as stored', () => {
    const shop = { open_until: 10, opened_at: 1, ends_at: 172_801 }
    const gold = {
      ...ROUND,
      tier: 'gold',
      offers: ['dd', 'bet', 'tree'],
      pick: 'dd',
      shop,
    }
    const paying = toRound(gold, [
      { kind: 'dd', seq: 0, amount: 12.5, state: 'paying' },
    ])
    const paid = toRound(gold, [
      { kind: 'dd', seq: 0, amount: 12.5, state: 'done' },
    ])
    const nothing = toRound(gold, [
      { kind: 'dd', seq: 0, amount: 0, state: 'none' },
    ])
    expect(paying?.shop).toEqual({
      open_until: 10,
      ends_at: 172_801,
      rebate: { amount_usd: 12.5, paid: 'paying' },
    })
    expect(paid?.shop?.rebate).toEqual({ amount_usd: 12.5, paid: 'done' })
    expect(nothing?.shop?.rebate).toEqual({ amount_usd: 0, paid: 'none' })
    // a rebate still being sent is something of the pick not settled yet
    expect(paying?.unsettled).toBe(true)
    expect(paid?.unsettled).toBe(false)
    expect(toRound(gold, [])?.unsettled).toBe(true)
  })

  test('the golden egg reads its feeding days', () => {
    const egg = {
      until: 9,
      feeds: 4,
      need: 10,
      counted_until: 5,
      settled: false,
    }
    expect(toRound({ ...ROUND, pick: 'egg', egg }, [])?.egg).toEqual({
      until: 9,
      feeds: 4,
      need: 10,
      settled: false,
      payout: null,
    })
  })

  test('a settled golden egg carries what it paid: hatched or cracked', () => {
    const egg = { until: 9, feeds: 10, need: 10, settled: true }
    const hatched = toRound({ ...ROUND, pick: 'egg', egg }, [
      { kind: 'egg', seq: 0, due_at: 9, amount: 350, state: 'done' },
    ])
    expect(hatched?.egg?.payout).toEqual({ amount_usd: 350, paid: 'done' })
    expect(hatched?.unsettled).toBe(false)
    const cracked = toRound(
      { ...ROUND, pick: 'egg', egg: { ...egg, feeds: 4 } },
      [{ kind: 'egg', seq: 0, due_at: 9, amount: 36, state: 'scheduled' }]
    )
    expect(cracked?.egg?.payout).toEqual({ amount_usd: 36, paid: 'waiting' })
    expect(cracked?.unsettled).toBe(true)
  })
})

describe('the payout made at the pick', () => {
  const T = 1_798_500_000
  const picked = (pick: string, tier = 'prismatic') => ({
    ...ROUND,
    tier,
    offers: tier === 'gold' ? ['bet', 'dd', 'tree'] : ROUND.offers,
    pick,
    picked_at: T,
    coin: pick === 'bet' ? 'heads' : null,
  })
  const lux = (state: string) =>
    toRound(picked('lux'), [
      {
        kind: 'parcel',
        seq: 1,
        due_at: T + 604_800,
        amount: 30,
        state: 'scheduled',
      },
      { kind: 'parcel', seq: 0, due_at: T, amount: 30, state },
    ])?.paid

  test('only a bound payout reads as 已到账', () => {
    expect(lux('done')).toBe('done')
    expect(lux('paying')).toBe('paying')
  })

  test('a due payout not sent yet (held at the cap, or waiting for the release) reads as 待发放', () => {
    expect(lux('scheduled')).toBe('waiting')
  })

  test('a dry-run payout reads as 待发放, never as paid', () => {
    expect(lux('dry')).toBe('waiting')
  })

  test('a state pay-bridge no longer sends reads as nothing', () => {
    expect(lux('failed')).toBeNull()
  })

  test('黄金赌约 is one payout with its parts', () => {
    const round = toRound(picked('bet', 'gold'), [
      {
        kind: 'bet',
        seq: 0,
        due_at: T,
        amount: 62,
        parts: { credit: 6, coin: 56 },
        state: 'dry',
      },
    ])
    expect(round).toMatchObject({
      picked: 'bet',
      coin: 'heads',
      paid: 'waiting',
    })
  })

  test('the golden egg pays nothing at the pick', () => {
    expect(toRound(picked('egg'), [])?.paid).toBeNull()
  })
})

describe('the payouts after the pick', () => {
  const T = 1_798_500_000
  const WEEK = 604_800
  const NOW = (T + WEEK + 60) * 1000
  const dicePick = { ...ROUND, pick: 'dice', picked_at: T }
  const roll = (seq: number, over: Record<string, unknown>) => ({
    kind: 'dice',
    seq,
    due_at: T + seq * WEEK,
    amount: null,
    dice: null,
    state: 'scheduled',
    ...over,
  })

  test('a due roll shows its faces before it is paid, as 待发放', () => {
    const round = toRound(
      dicePick,
      [
        roll(0, { dice: [1, 2, 3, 4], amount: 20, state: 'done' }),
        roll(1, { dice: [6, 6, 5, 1], amount: 36 }),
        roll(2, {}),
      ],
      NOW
    )
    expect(round?.paid).toBe('done')
    expect(round?.later).toEqual([
      {
        kind: 'dice',
        due_at: T + WEEK,
        amount_usd: 36,
        dice: [6, 6, 5, 1],
        paid: 'waiting',
      },
      {
        kind: 'dice',
        due_at: T + 2 * WEEK,
        amount_usd: null,
        dice: null,
        paid: 'later',
      },
    ])
  })

  test('a payout being sent reads as 发放中', () => {
    const round = toRound(
      dicePick,
      [
        roll(0, { dice: [1, 2, 3, 4], amount: 20, state: 'done' }),
        roll(1, { dice: [6, 6, 5, 1], amount: 36, state: 'paying' }),
      ],
      NOW
    )
    expect(round?.later[0].paid).toBe('paying')
  })

  const hedgePick = (hedge: Record<string, unknown>) => ({
    ...ROUND,
    offers: ['hedge', 'egg', 'lux'],
    pick: 'hedge',
    picked_at: T,
    hedge: { until: T + 2 * WEEK, ...hedge },
  })
  const first = { kind: 'credit', seq: 0, due_at: T, amount: 20, state: 'done' }
  /** What an older pay-bridge leaves out */
  const NO_TERMS = { mult: null, cap_usd: null, bonus_days: null, min_pay: 0 }

  test('对冲基金 before a top-up has only its open window', () => {
    const round = toRound(
      hedgePick({ state: 'open', bonus: null }),
      [first],
      NOW
    )
    expect(round?.hedge).toEqual({
      state: 'open',
      until: T + 2 * WEEK,
      bonus_usd: null,
      paid: null,
      ...NO_TERMS,
    })
    expect(round?.later).toEqual([])
  })

  test('对冲基金 says its terms when pay-bridge sends them', () => {
    const terms = (over: Record<string, unknown>) =>
      toRound(hedgePick({ state: 'open', bonus: null, ...over }), [first], NOW)
        ?.hedge
    expect(terms({ mult: 10, cap: 500, bonus_days: 180 })).toMatchObject({
      mult: 10,
      cap_usd: 500,
      bonus_days: 180,
    })
    expect(terms({ min_pay: 50 })?.min_pay).toBe(50)
    // a number that is not a positive one is no term at all
    expect(terms({ mult: 0, cap: '500', bonus_days: -1 })).toMatchObject(
      NO_TERMS
    )
  })

  test('对冲基金’s bonus comes later as its own payout', () => {
    const grants = (state: string) => [
      first,
      { kind: 'hedge', seq: 0, due_at: T + 3600, amount: 480, state },
    ]
    const at = (state: string) =>
      toRound(hedgePick({ state: 'paying', bonus: 480 }), grants(state), NOW)
        ?.hedge
    expect(at('scheduled')).toEqual({
      state: 'paying',
      until: T + 2 * WEEK,
      bonus_usd: 480,
      paid: 'waiting',
      ...NO_TERMS,
    })
    expect(at('paying')?.paid).toBe('paying')
    expect(at('done')?.paid).toBe('done')
  })

  test('对冲基金 used up by a top-up whose own bonus was larger adds nothing, and is not pending', () => {
    const round = toRound(
      hedgePick({ state: 'paid', bonus: 0 }),
      [
        first,
        { kind: 'hedge', seq: 0, due_at: T + 3600, amount: 0, state: 'none' },
      ],
      NOW
    )
    expect(round?.hedge).toEqual({
      state: 'paid',
      until: T + 2 * WEEK,
      bonus_usd: 0,
      paid: 'none',
      ...NO_TERMS,
    })
  })

  test('摇钱树 counts its days from the round, never from a day payout’s date seq', () => {
    const tree = { until: T + 30 * 86_400, days: 3, max: 20 }
    const round = toRound(
      {
        ...ROUND,
        tier: 'gold',
        offers: ['tree', 'dd', 'bet'],
        pick: 'tree',
        picked_at: T,
        tree,
      },
      [
        { kind: 'credit', seq: 0, due_at: T, amount: 5, state: 'done' },
        {
          kind: 'tree',
          seq: 20270105,
          due_at: T + 86_400,
          amount: 2,
          state: 'done',
        },
        {
          kind: 'tree',
          seq: 20270106,
          due_at: T + 2 * 86_400,
          amount: 2,
          state: 'scheduled',
        },
      ],
      NOW
    )
    expect(round).toMatchObject({
      paid: 'done',
      tree: { days: 3, max: 20, until: T + 30 * 86_400 },
      later: [],
    })
  })

  test('摇钱树 sums its use days’ payouts, sent and not yet', () => {
    const round = toRound(
      {
        ...ROUND,
        tier: 'gold',
        offers: ['tree', 'dd', 'bet'],
        pick: 'tree',
        picked_at: T,
        tree: { until: T + 30 * 86_400, days: 3, max: 20, settled: false },
      },
      [
        { kind: 'credit', seq: 0, due_at: T, amount: 5, state: 'done' },
        {
          kind: 'tree',
          seq: 20270105,
          due_at: T + 1,
          amount: 2,
          state: 'done',
        },
        {
          kind: 'tree',
          seq: 20270106,
          due_at: T + 2,
          amount: 2,
          state: 'done',
        },
        {
          kind: 'tree',
          seq: 20270107,
          due_at: T + 3,
          amount: 2,
          state: 'paying',
        },
      ],
      NOW
    )
    expect(round?.tree).toMatchObject({ paid_usd: 4, waiting_usd: 2 })
    // its window is the last of the pick's: the row stays until it ends
    expect(round?.until_at).toBe(T + 30 * 86_400)
    expect(round?.unsettled).toBe(true)
  })

  test('对冲基金 with no top-up in time has expired', () => {
    expect(
      toRound(hedgePick({ state: 'expired', bonus: null }), [first], NOW)?.hedge
        ?.state
    ).toBe('expired')
  })
})

describe('loadWrapped', () => {
  test('a token without wallet access reads as off, not as a failure', async () => {
    vi.mocked(api.get).mockResolvedValue({
      status: 401,
      data: { wrapped: null, message: 'unauthorized' },
    })
    await expect(loadWrapped()).resolves.toMatchObject({
      eligible: false,
      round: null,
      unauthorized: true,
    })
  })

  test('an account outside a staged opening reads as off', async () => {
    vi.mocked(api.get).mockResolvedValue({
      status: 200,
      data: { wrapped: null },
    })
    await expect(loadWrapped()).resolves.toMatchObject({ eligible: false })
  })

  test('a 502 is a failure the page can retry', async () => {
    vi.mocked(api.get).mockResolvedValue({
      status: 502,
      data: { wrapped: null },
    })
    await expect(loadWrapped()).rejects.toThrow()
  })
})

describe('pickAugment', () => {
  test('a pick refused because another tab picked returns the stored pick', async () => {
    vi.mocked(api.post).mockResolvedValue({
      status: 409,
      data: {
        result: 'taken',
        ...makeWire({ round: { ...ROUND, pick: 'lux' } }),
      },
    })
    await expect(pickAugment('dice')).resolves.toMatchObject({
      result: 'taken',
      round: { picked: 'lux' },
    })
  })

  test('an offer that is not on the table returns the offers that are', async () => {
    const now = { ...ROUND, offers: ['egg', 'hedge', 'credit66'] }
    vi.mocked(api.post).mockResolvedValue({
      status: 400,
      data: { result: 'bad_offer', ...makeWire({ round: now }) },
    })
    await expect(pickAugment('dice')).resolves.toMatchObject({
      result: 'bad_offer',
      round: { picked: null, offer: ['egg', 'hedge', 'credit66'] },
    })
  })

  test('a closed round keeps its offers and says steps are closed', async () => {
    vi.mocked(api.post).mockResolvedValue({
      status: 409,
      data: { result: 'closed', ...makeWire({ round: ROUND, open: false }) },
    })
    await expect(pickAugment('dice')).resolves.toMatchObject({
      result: 'closed',
      open: false,
      round: { picked: null },
    })
  })

  test('a closed window with no round is a refusal: nothing changed', async () => {
    vi.mocked(api.post).mockResolvedValue({
      status: 409,
      data: { result: 'closed', wrapped: null },
    })
    const error = await pickAugment('dice').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Refused)
    expect(error).toMatchObject({ refused: true, result: 'closed' })
  })

  test('a lost answer is not a refusal: the pick may be stored', async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('timeout of 15000ms'))
    const error = await pickAugment('dice').catch((e: unknown) => e)
    expect(error).not.toBeInstanceOf(Refused)
    vi.mocked(api.post).mockResolvedValue({ status: 502, data: {} })
    const bad = await pickAugment('dice').catch((e: unknown) => e)
    expect(bad).toBeInstanceOf(Error)
    expect(bad).not.toBeInstanceOf(Refused)
  })
})

describe('refreshRound', () => {
  test('a refresh after a pick elsewhere returns the pick, not new offers', async () => {
    vi.mocked(api.post).mockResolvedValue({
      status: 409,
      data: {
        result: 'picked',
        ...makeWire({ round: { ...ROUND, pick: 'egg' } }),
      },
    })
    await expect(refreshRound()).resolves.toMatchObject({
      result: 'picked',
      round: { picked: 'egg' },
    })
  })
})

describe('openShop', () => {
  test('a shop past its days to open comes back unopened, not as a failure', async () => {
    const shop = { open_until: 10, opened_at: null, ends_at: null }
    vi.mocked(api.post).mockResolvedValue({
      status: 409,
      data: {
        result: 'closed',
        ...makeWire({
          round: {
            ...ROUND,
            tier: 'gold',
            offers: ['dd', 'bet', 'tree'],
            pick: 'dd',
            shop,
          },
        }),
      },
    })
    await expect(openShop()).resolves.toMatchObject({
      shop: { open_until: 10, ends_at: null },
    })
  })
})

describe('claimEnd', () => {
  test('pay-bridge end wins, else the built-in one', () => {
    expect(claimEnd({ claim_ends_at: 100 })).toBe(100_000)
    expect(claimEnd({ claim_ends_at: null })).toBe(CLAIM_END)
  })
})

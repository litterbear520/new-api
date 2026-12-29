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

import { Refused, toRound, type Outcome, type WrappedRound } from '../api'
import {
  mountReward,
  setHedgeTerms,
  type RewardOptions,
  type RewardUi,
} from '../scene/reward.js'

/** 2027-01-03 12:00 台北时间; every date below is counted from it */
const NOW = Date.parse('2027-01-03T12:00:00+08:00')
const S = NOW / 1000
const DAY = 86_400
const GOLD = {
  tier: 'gold',
  offers: ['dd', 'tree', 'bet'],
  refreshed: false,
  pick: null,
  coin: null,
}
const PRISM = { ...GOLD, tier: 'prismatic', offers: ['lux', 'egg', 'hedge'] }

function round(raw: object, grants: object[] = []): WrappedRound {
  const r = toRound(raw, grants, NOW)
  if (!r) throw new Error('not a round')
  return r
}
const answer = (
  raw: object,
  result = 'refreshed',
  open = true,
  grants: object[] = []
): Outcome => ({ result, open, round: round(raw, grants) })

/** A pick made `ago` days before NOW, with its payout at the pick */
const picked = (base: object, pick: string, ago: number, over = {}) => ({
  ...base,
  refreshed: true,
  pick,
  picked_at: S - ago * DAY,
  ...over,
})
const atPick = (kind: string, amount: number, ago: number, state = 'done') => ({
  kind,
  seq: 0,
  due_at: S - ago * DAY,
  amount,
  state,
})

let rm = true
beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  rm = true
  vi.stubGlobal('matchMedia', () => ({ matches: rm }))
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const ROOT_PARTS = 'sa stage head title odds table result rbody foot hint dock'

function show(
  r: WrappedRound,
  over: Partial<RewardOptions> = {},
  w = 1440,
  h = 900
) {
  const root = document.createElement('div')
  Object.defineProperties(root, {
    clientWidth: { value: w },
    clientHeight: { value: h },
  })
  root.innerHTML = ROOT_PARTS.split(' ')
    .map((k) => `<div data-r="${k}"></div>`)
    .join('')
  document.body.appendChild(root)
  let ui: RewardUi | null = null
  const opts: RewardOptions = {
    round: r,
    open: true,
    onUi: (next) => {
      ui = next
    },
    onPanel: vi.fn(),
    refresh: vi.fn(),
    pick: vi.fn(),
    reload: vi.fn(),
    reread: vi.fn(),
    shop: vi.fn(),
    onShopEnded: vi.fn(),
    onRefreshFailed: vi.fn(),
    onFocus: vi.fn(),
    active: () => true,
    ...over,
  }
  const scene = mountReward(root, opts)
  const part = (k: string) =>
    root.querySelector<HTMLElement>(`[data-r="${k}"]`) as HTMLElement
  const slots = () =>
    [...part('table').querySelectorAll<HTMLElement>('.card')].slice(0, 3)
  return {
    scene,
    root,
    opts,
    ui: () => ui as unknown as RewardUi,
    body: () => part('rbody').textContent ?? '',
    hint: () => part('hint'),
    dock: () => part('dock'),
    slots,
    // the offers face up on the table, by name
    faces: () => slots().map((c) => c.querySelector('.name')?.textContent),
    pressed: () => slots().map((c) => c.getAttribute('aria-pressed')),
  }
}
const dealt = () => vi.advanceTimersByTimeAsync(6000)

describe('the claimed panel', () => {
  test('a settled egg that was fed every day shows it hatched, with its payout', () => {
    const r = round(
      picked(PRISM, 'egg', 31, {
        egg: { until: S - DAY, feeds: 10, need: 10, settled: true },
      }),
      [{ kind: 'egg', seq: 0, due_at: S - DAY, amount: 350, state: 'done' }]
    )
    const s = show(r)
    expect(s.body()).toContain('$350')
    expect(s.body()).toContain('已到账 · 已孵出')
    expect(s.body()).not.toContain('待孵出')
  })

  test('a settled egg not fed enough shows it cracked, and what that pays', () => {
    const r = round(
      picked(PRISM, 'egg', 31, {
        egg: { until: S - DAY, feeds: 4, need: 10, settled: true },
      }),
      [{ kind: 'egg', seq: 0, due_at: S - DAY, amount: 36, state: 'scheduled' }]
    )
    const s = show(r)
    expect(s.body()).toContain('$36')
    expect(s.body()).toContain('待发放 · 没喂满，蛋裂开了 · 喂食日 4/10')
  })

  test('an egg still being fed shows its days and its last day', () => {
    const r = round(
      picked(PRISM, 'egg', 8, {
        egg: { until: S + 22 * DAY, feeds: 3, need: 10, settled: false },
      })
    )
    expect(show(r).body()).toContain('待孵出 · 喂食日 3/10 · 截至 1月25日')
  })

  test('parcels show their own days and states, not "7 and 14 days later"', () => {
    const r = round(picked(PRISM, 'lux', 8), [
      atPick('parcel', 30, 8),
      { kind: 'parcel', seq: 1, due_at: S - DAY, amount: 30, state: 'done' },
      {
        kind: 'parcel',
        seq: 2,
        due_at: S + 6 * DAY,
        amount: 30,
        state: 'scheduled',
      },
    ])
    const body = show(r).body()
    expect(body).toContain('$30 已到账')
    expect(body).toContain('1月9日 $30')
    expect(body).not.toContain('天后')
  })

  test('pouches show the days pay-bridge set for them', () => {
    const r = round(
      picked(GOLD, 'greed', 8, { offers: ['greed', 'dd', 'bet'] }),
      [
        atPick('pouch', 7, 8),
        ...[1, 2, 3, 4].map((k) => ({
          kind: 'pouch',
          seq: k,
          due_at: S - 8 * DAY + k * 7 * DAY,
          amount: 7,
          state: k === 1 ? 'done' : 'scheduled',
        })),
      ]
    )
    const body = show(r).body()
    expect(body).toContain('$7 已到账')
    for (const day of ['1月9日', '1月16日', '1月23日']) {
      expect(body).toContain(day + ' $7')
    }
  })

  test('a later roll not due yet shows its day', () => {
    const r = round(
      picked(PRISM, 'dice', 8, { offers: ['dice', 'egg', 'lux'] }),
      [
        { ...atPick('dice', 28, 8), dice: [3, 4, 3, 4] },
        {
          kind: 'dice',
          seq: 1,
          due_at: S - DAY,
          amount: 30,
          dice: [4, 4, 4, 3],
          state: 'scheduled',
        },
        {
          kind: 'dice',
          seq: 2,
          due_at: S + 6 * DAY,
          amount: null,
          dice: null,
          state: 'scheduled',
        },
      ]
    )
    const body = show(r).body()
    expect(body).toContain('$30 待发放')
    expect(body).toContain('1月9日再掷')
  })

  test('the money tree shows its use days, their last day, and what they paid', () => {
    const r = round(
      picked(GOLD, 'tree', 8, {
        tree: { until: S + 22 * DAY, days: 3, max: 20, settled: false },
      }),
      [
        atPick('credit', 5, 8),
        {
          kind: 'tree',
          seq: 20261228,
          due_at: S - 5 * DAY,
          amount: 2,
          state: 'done',
        },
        {
          kind: 'tree',
          seq: 20261229,
          due_at: S - 4 * DAY,
          amount: 2,
          state: 'paying',
        },
      ]
    )
    const body = show(r).body()
    expect(body).toContain('使用日 3/20 · 截至 1月25日')
    expect(body).toContain('使用日已得 $2 · $2 待发放')
  })

  test('an open hedge says what the next top-up gets and until when', () => {
    const r = round(
      picked(PRISM, 'hedge', 1, {
        hedge: { state: 'open', until: S + 13 * DAY, bonus: null },
      }),
      [atPick('credit', 20, 1)]
    )
    expect(show(r).body()).toContain(
      '已到账 · 下一笔充值送 10 倍 · 最多 $500 · 截至 1月16日'
    )
    // an older pay-bridge does not say how long the bonus lasts
    expect(show(r).body()).not.toContain('天有效')
  })

  test('a hedge whose top-up bonus lasts longer says so, before and after the top-up', () => {
    const terms = { mult: 10, cap: 500, bonus_days: 180 }
    const open = show(
      round(
        picked(PRISM, 'hedge', 1, {
          hedge: { state: 'open', until: S + 13 * DAY, bonus: null, ...terms },
        }),
        [atPick('credit', 20, 1)]
      )
    )
    expect(open.body()).toContain(
      '下一笔充值送 10 倍 · 最多 $500 · 180 天有效 · 截至 1月16日'
    )
    expect(open.root.querySelector('[data-r="foot"]')?.textContent).toBe(
      '$20 为 30 天限时额度'
    )
    const taken = show(
      round(
        picked(PRISM, 'hedge', 3, {
          hedge: { state: 'paying', until: S + 11 * DAY, bonus: 480, ...terms },
        }),
        [
          atPick('credit', 20, 3),
          { ...atPick('hedge', 480, 1, 'scheduled'), kind: 'hedge' },
        ]
      )
    )
    expect(taken.body()).toContain('充值加赠 $480')
    expect(taken.body()).toContain('180 天有效')
  })

  describe('with pay-bridge’s own terms', () => {
    const USUAL = {
      mult: 10,
      cap_usd: 500,
      min_pay: 0,
      bonus_days: 30,
      days: 14,
    }
    afterEach(() => setHedgeTerms(USUAL))
    const openHedge = () =>
      show(
        round(
          picked(PRISM, 'hedge', 1, {
            hedge: { state: 'open', until: S + 13 * DAY, bonus: null },
          }),
          [atPick('credit', 20, 1)]
        )
      )
    const offerCard = () => {
      const s = show(round(PRISM))
      const k = s.faces().indexOf('对冲基金')
      return s.slots()[k].textContent ?? ''
    }

    test('the offer card says how long the top-up bonus lasts before the pick', () => {
      expect(offerCard()).not.toContain('天有效')
      setHedgeTerms({ ...USUAL, bonus_days: 180 })
      const card = offerCard()
      expect(card).toContain('14 天内下一笔充值送 10 倍 · 最多 $500')
      expect(card).toContain('加赠 180 天有效 · 该笔充值不退款')
    })

    test('a smallest top-up that reaches the cap reads as pay this much, get that much', () => {
      setHedgeTerms({ ...USUAL, min_pay: 50, bonus_days: 180 })
      const card = offerCard()
      expect(card).toContain('送$500')
      expect(card).toContain('14 天内单笔充值满 ¥50 送 $500')
      expect(card).not.toContain('倍')
      expect(openHedge().body()).toContain(
        '已到账 · 单笔充值满 ¥50 送 $500 · 截至 1月16日'
      )
    })

    test('a smaller smallest top-up keeps the multiplier', () => {
      setHedgeTerms({ ...USUAL, min_pay: 20 })
      expect(offerCard()).toContain('单笔充值满 ¥20 送 10 倍 · 最多 $500')
    })

    test('an older pay-bridge that sends no terms leaves the card as it is', () => {
      setHedgeTerms({ ...USUAL, min_pay: 50 })
      setHedgeTerms(null)
      expect(offerCard()).toContain('单笔充值满 ¥50 送 $500')
    })
  })

  test('a hedge whose bonus lasts the usual days keeps the usual footer', () => {
    const s = show(
      round(
        picked(PRISM, 'hedge', 1, {
          hedge: {
            state: 'open',
            until: S + 13 * DAY,
            bonus: null,
            mult: 10,
            cap: 500,
            bonus_days: 30,
          },
        }),
        [atPick('credit', 20, 1)]
      )
    )
    expect(s.body()).not.toContain('天有效')
    expect(s.root.querySelector('[data-r="foot"]')?.textContent).toBe(
      '均为 30 天限时额度'
    )
  })
})

describe('DD街区', () => {
  const dd = (ago: number, shop: object, grants: object[] = []) =>
    round(picked(GOLD, 'dd', ago, { shop }), grants)

  test('a shop within its days to open offers 开店, with its last day', () => {
    const s = show(dd(1, { open_until: S + 13 * DAY, ends_at: null }))
    expect(s.root.querySelector('[data-slot="shop"]')).not.toBeNull()
    expect(s.body()).toContain('开店截至 1月16日')
  })

  test('a shop past its days to open offers nothing', () => {
    const s = show(dd(15, { open_until: S - 1, ends_at: null }))
    expect(s.root.querySelector('[data-slot="shop"]')).toBeNull()
    expect(s.body()).toContain('开店期已过')
  })

  test('a running shop that ends while shown says so and reads the rebate again', async () => {
    const shop = {
      open_until: S + 12 * DAY,
      opened_at: S - 2 * DAY,
      ends_at: S + 1,
    }
    const s = show(dd(2, shop))
    expect(s.body()).toContain('1 折进行中')
    await vi.advanceTimersByTimeAsync(2000)
    expect(s.body()).not.toContain('进行中 · 00:00:00')
    expect(s.body()).toContain('1 折已结束 · 返现结算中')
    expect(s.opts.onShopEnded).toHaveBeenCalledTimes(1)
    // the rebate read again
    s.scene.update(
      dd(2, shop, [
        { kind: 'dd', seq: 0, due_at: S, amount: 12.5, state: 'done' },
      ])
    )
    expect(s.body()).toContain('1 折已结束 · 已返 $12.5')
  })

  test('开店 answered with a shop past its days shows it, without a failure', async () => {
    const open = dd(14, { open_until: S + 60, ends_at: null })
    const s = show(open, {
      shop: () => Promise.resolve(dd(14, { open_until: S - 1, ends_at: null })),
    })
    await expect(s.scene.openShop()).resolves.toBeUndefined()
    expect(s.root.querySelector('[data-slot="shop"]')).toBeNull()
    expect(s.body()).toContain('开店期已过')
  })

  test('开店 answered with a shop opened elsewhere and over shows it ended', async () => {
    const open = dd(5, { open_until: S + 9 * DAY, ends_at: null })
    const over = {
      open_until: S + 9 * DAY,
      opened_at: S - 3 * DAY,
      ends_at: S - DAY,
    }
    const s = show(open, { shop: () => Promise.resolve(dd(5, over)) })
    await s.scene.openShop()
    expect(s.body()).toContain('1 折已结束')
    expect(s.body()).not.toContain('00:00:00')
  })
})

describe('the layout', () => {
  test('a phone held sideways (844×330 under the bar) can reach the dock', async () => {
    const s = show(round(GOLD), {}, 844, 330)
    await dealt()
    const least = parseFloat(s.root.style.minHeight)
    expect(least).toBeGreaterThan(330)
    expect(parseFloat(s.dock().style.top) + 48).toBeLessThanOrEqual(least)
  })

  test('a tall window keeps the scene to its own height', async () => {
    const s = show(round(GOLD), {}, 1440, 900)
    await dealt()
    expect(parseFloat(s.root.style.minHeight)).toBeLessThan(900)
    expect(parseFloat(s.dock().style.top) + 48).toBeLessThanOrEqual(900)
  })

  test('a short portrait phone (390×560) can reach the dock', async () => {
    const s = show(round(GOLD), {}, 390, 560)
    await dealt()
    const least = parseFloat(s.root.style.minHeight)
    expect(least).toBeGreaterThan(560)
    expect(parseFloat(s.dock().style.top) + 48).toBeLessThanOrEqual(least)
  })
})

describe('refresh', () => {
  test('a refresh refused because another tab picked shows that pick, with no refresh left', async () => {
    const tree = picked(GOLD, 'tree', 0, {
      tree: { until: S + 30 * DAY, days: 0, max: 20, settled: false },
    })
    const s = show(round(GOLD), {
      refresh: () =>
        Promise.resolve(answer(tree, 'picked', true, [atPick('credit', 5, 0)])),
    })
    await dealt()
    const done = s.scene.refresh()
    await vi.advanceTimersByTimeAsync(3000)
    await done
    expect(s.ui()).toMatchObject({ phase: 'done', canRefresh: false })
    expect(s.body()).toContain('摇钱树')
    expect(s.opts.onRefreshFailed).not.toHaveBeenCalled()
  })

  test('a refresh answered closed keeps the three and allows nothing more', async () => {
    const s = show(round(GOLD), {
      refresh: () => Promise.resolve(answer(GOLD, 'closed', false)),
    })
    await dealt()
    const done = s.scene.refresh()
    await vi.advanceTimersByTimeAsync(3000)
    await done
    s.slots()[0].click()
    expect(s.ui()).toMatchObject({
      closed: true,
      canPick: false,
      canRefresh: false,
    })
    expect(s.hint().textContent).toBe('年度奖励已截止')
    expect(s.hint().classList.contains('on')).toBe(true)
  })

  test('a quick refresh during the phone card’s fade leaves it shown and pickable', async () => {
    rm = false
    const next = { ...GOLD, refreshed: true, offers: ['dd', 'greed', 'bet'] }
    const s = show(
      round(GOLD),
      { refresh: () => Promise.resolve(answer(next)) },
      390,
      844
    )
    await vi.advanceTimersByTimeAsync(8000)
    s.slots()[0].click()
    const done = s.scene.refresh()
    await vi.advanceTimersByTimeAsync(6000)
    await done
    const tilt = s.root.querySelector<HTMLElement>('.land .tilt')
    expect(tilt?.style.opacity).toBe('1')
    expect(s.ui().canPick).toBe(true)
  })
})

describe('the pick', () => {
  const credit33 = picked(GOLD, 'credit33', 0, {
    offers: ['credit33', 'dd', 'tree'],
  })

  test('picked in another tab from other offers: its pick shows, with no other card beside it', async () => {
    const s = show(round(GOLD), {
      pick: () =>
        Promise.resolve(
          answer(credit33, 'taken', true, [atPick('credit', 33, 0)])
        ),
    })
    await dealt()
    s.slots()[0].click() // DD街区
    await expect(s.scene.pick()).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(2500)
    expect(s.ui().phase).toBe('done')
    expect(s.body()).toContain('获得 33 刀')
    const shown = s.slots().filter((c) => c.style.opacity !== '0')
    expect(shown.map((c) => c.querySelector('.name')?.textContent)).toEqual([
      '获得 33 刀',
    ])
  })

  test('the pick stored here after a refresh elsewhere shows the stored three', async () => {
    const elsewhere = picked(GOLD, 'dd', 0, {
      offers: ['credit33', 'greed', 'dd'],
      shop: { open_until: S + 14 * DAY, ends_at: null },
    })
    const s = show(round(GOLD), {
      pick: () => Promise.resolve(answer(elsewhere, 'picked')),
    })
    await dealt()
    s.slots()[0].click()
    await s.scene.pick()
    await vi.advanceTimersByTimeAsync(4000)
    expect(s.ui().phase).toBe('result')
    expect(s.faces()).toEqual(['获得 33 刀', '贪财', 'DD街区'])
  })

  test('an offer no longer on the table: the new offers go on it and the slide springs back', async () => {
    const now = {
      ...GOLD,
      refreshed: true,
      offers: ['greed', 'credit33', 'bet'],
    }
    const s = show(round(GOLD), {
      pick: () => Promise.resolve(answer(now, 'bad_offer')),
    })
    await dealt()
    s.slots()[0].click()
    await expect(s.scene.pick()).rejects.toThrow()
    expect(s.faces()).toEqual(['贪财', '获得 33 刀', '黄金赌约'])
    expect(s.ui()).toMatchObject({
      phase: 'offer',
      canPick: false,
      refreshesLeft: 0,
    })
  })

  test('a pick answered closed allows no other', async () => {
    const s = show(round(GOLD), {
      pick: () => Promise.resolve(answer(GOLD, 'closed', false)),
    })
    await dealt()
    s.slots()[0].click()
    await expect(s.scene.pick()).rejects.toThrow()
    expect(s.ui()).toMatchObject({ closed: true, canPick: false })
    expect(s.hint().textContent).toBe('年度奖励已截止')
  })

  test('a refusal with nothing stored lets the same pick be tried again', async () => {
    const s = show(round(GOLD), {
      pick: () => Promise.reject(new Refused('pick', 'no_round')),
    })
    await dealt()
    s.slots()[0].click()
    await expect(s.scene.pick()).rejects.toThrow()
    expect(s.ui().canPick).toBe(true)
    expect(s.opts.reread).not.toHaveBeenCalled()
  })

  test('a lost answer: nothing can be picked until the state is read again', async () => {
    const stored = picked(GOLD, 'dd', 0, {
      shop: { open_until: S + 14 * DAY, ends_at: null },
    })
    let readBack!: (v: { round: WrappedRound; open: boolean }) => void
    const s = show(round(GOLD), {
      pick: () => Promise.reject(new Error('timeout of 15000ms')),
      reread: () => new Promise((resolve) => (readBack = resolve)),
    })
    await dealt()
    s.slots()[0].click()
    await expect(s.scene.pick()).rejects.toThrow()
    expect(s.ui().canPick).toBe(false)
    expect(s.hint().textContent).toBe('没收到结果，正在重新读取…')
    s.slots()[1].click()
    expect(s.ui().canPick).toBe(false)
    await vi.advanceTimersByTimeAsync(10)
    readBack({ round: round(stored), open: true })
    await vi.advanceTimersByTimeAsync(10)
    // it was stored: the claimed panel, no second choice
    expect(s.ui().phase).toBe('done')
    expect(s.body()).toContain('DD街区')
  })

  test('a lost answer that cannot be read back keeps the pick closed and says so', async () => {
    const reread = vi.fn(() => Promise.reject(new Error('offline')))
    const s = show(round(GOLD), {
      pick: () => Promise.reject(new Error('timeout of 15000ms')),
      reread,
    })
    await dealt()
    s.slots()[0].click()
    await expect(s.scene.pick()).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(6000)
    expect(reread).toHaveBeenCalledTimes(3)
    expect(s.ui().canPick).toBe(false)
    expect(s.hint().textContent).toBe('没确认到结果，请关闭后重新打开')
    // reopened: the state read again says nothing was stored
    s.scene.update(round(GOLD), true)
    expect(s.ui().canPick).toBe(true)
  })

  test('while the slide is held no other card can be selected, and the pick is the held offer', async () => {
    const pick = vi.fn((id: string) =>
      Promise.resolve(
        answer(
          picked(GOLD, id, 0, {
            shop: { open_until: S + 14 * DAY, ends_at: null },
          }),
          'picked'
        )
      )
    )
    const s = show(round(GOLD), { pick })
    await dealt()
    s.slots()[0].click()
    s.scene.hold(true)
    s.slots()[1].click()
    expect(s.pressed()).toEqual(['true', 'false', 'false'])
    expect(s.ui().canRefresh).toBe(false)
    await s.scene.pick()
    expect(pick).toHaveBeenCalledWith('dd')
  })

  test('let go, the slide frees the cards again', async () => {
    const s = show(round(GOLD))
    await dealt()
    s.slots()[0].click()
    s.scene.hold(true)
    s.scene.hold(false)
    s.slots()[1].click()
    expect(s.pressed()).toEqual(['false', 'true', 'false'])
  })
})

describe('a round from outside', () => {
  test('new offers read again replace the ones on the table', async () => {
    const s = show(round(GOLD))
    await dealt()
    s.scene.update(
      round({ ...GOLD, refreshed: true, offers: ['bet', 'greed', 'credit33'] }),
      true
    )
    expect(s.faces()).toEqual(['黄金赌约', '贪财', '获得 33 刀'])
    expect(s.ui().refreshesLeft).toBe(0)
  })

  test('a pick read again replaces the offers with its claimed panel', async () => {
    const s = show(round(GOLD))
    await dealt()
    s.scene.update(
      round(picked(GOLD, 'bet', 0, { coin: 'tails' }), [
        { kind: 'bet', seq: 0, due_at: S, amount: 22, state: 'done' },
      ])
    )
    expect(s.ui().phase).toBe('done')
    expect(s.body()).toContain('共得 $22')
  })

  test('a round that comes in during the deal waits for it', async () => {
    const s = show(round(GOLD))
    s.scene.update(
      round({ ...GOLD, refreshed: true, offers: ['bet', 'greed', 'credit33'] }),
      true
    )
    await dealt()
    expect(s.faces()).toEqual(['黄金赌约', '贪财', '获得 33 刀'])
  })
})

describe('past its window, not settled yet', () => {
  test('an egg whose feeding days are over says it is being worked out, with no past day', () => {
    const r = round(
      picked(PRISM, 'egg', 12, {
        egg: { until: S - DAY, feeds: 4, need: 10, settled: false },
      })
    )
    const body = show(r).body()
    expect(body).toContain('孵化结算中 · 喂食日 4/10')
    expect(body).not.toContain('截至')
    expect(body).not.toContain('待孵出')
  })

  test('a money tree whose use days are over says it is being worked out, with no past day', () => {
    const r = round(
      picked(GOLD, 'tree', 12, {
        tree: { until: S - DAY, days: 3, max: 20, settled: false },
      }),
      [atPick('credit', 5, 12)]
    )
    const body = show(r).body()
    expect(body).toContain('使用日 3/20 · 使用日结算中')
    expect(body).not.toContain('截至')
  })
})

describe('the claimed panel’s wording', () => {
  test('the money tree’s second line is a line like the first, not grey helper text', () => {
    const r = round(
      picked(GOLD, 'tree', 8, {
        tree: { until: S + 22 * DAY, days: 3, max: 20, settled: false },
      }),
      [
        atPick('credit', 5, 8),
        {
          kind: 'tree',
          seq: 20261228,
          due_at: S - 5 * DAY,
          amount: 2,
          state: 'paying',
        },
      ]
    )
    const s = show(r)
    const lines = [
      ...s.root.querySelectorAll<HTMLElement>('[data-r="rbody"] .rs-line'),
    ]
    expect(lines.map((l) => l.textContent)).toEqual([
      '已到账 · 使用日 3/20 · 截至 1月25日',
      '使用日已得 $0 · $2 待发放',
    ])
    // no part breaks inside: a lone 天 cannot wrap onto a line of its own
    for (const l of lines) {
      for (const part of l.children) expect(part.className).toBe('nw')
    }
  })

  test('a top-up whose own bonus was larger says the hedge adds nothing', () => {
    const r = round(
      picked(PRISM, 'hedge', 3, {
        hedge: { state: 'paid', until: S + 11 * DAY, bonus: 0 },
      }),
      [atPick('credit', 20, 3)]
    )
    expect(show(r).body()).toContain('这笔充值的赠送已超过对冲基金，不再加赠')
  })

  test('the line under the slide gives the last day to pick, in 台北时间', () => {
    const endsAt = Date.parse('2027-01-08T00:00:00+08:00') / 1000
    expect(show(round(GOLD), { endsAt }).hint().textContent).toBe(
      '1月7日前选定 · 选定后不能更改'
    )
    document.body.innerHTML = ''
    expect(show(round(GOLD)).hint().textContent).toBe('选定后不能更改')
  })
})

describe('what is read out', () => {
  test('the landing copy of the selected card says nothing while it is unseen', async () => {
    const land = (r: HTMLElement) => r.querySelector<HTMLElement>('.card.land')
    // wide: the landing copy is never shown before a pick
    const wide = show(round(GOLD))
    expect(land(wide.root)?.getAttribute('aria-hidden')).toBe('true')
    await dealt()
    wide.slots()[0].click()
    await vi.advanceTimersByTimeAsync(1000)
    expect(land(wide.root)?.classList.contains('off')).toBe(true)
    expect(land(wide.root)?.getAttribute('aria-hidden')).toBe('true')
    document.body.innerHTML = ''
    // a phone shows it under the three: then it is read out
    rm = false
    const phone = show(round(GOLD), {}, 390, 844)
    expect(land(phone.root)?.getAttribute('aria-hidden')).toBe('true')
    await vi.advanceTimersByTimeAsync(8000)
    expect(land(phone.root)?.classList.contains('off')).toBe(false)
    expect(land(phone.root)?.getAttribute('aria-hidden')).toBeNull()
  })
})

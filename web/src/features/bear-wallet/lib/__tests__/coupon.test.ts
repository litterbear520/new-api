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
import { describe, expect, test } from 'vitest'

import type { Hedge } from '@/features/wrapped/api'

import {
  couponFullPay,
  couponIsFlat,
  couponPending,
  couponQuote,
  topupCoupon,
  type TopupCoupon,
} from '../coupon'
import { quote, type BonusTier, type FirstRule } from '../rules'

const NOW = 1_800_000_000
const DAY = 86_400
const TIERS: BonusTier[] = [
  { min: 10, rate: 0.03 },
  { min: 50, rate: 0.08 },
  { min: 500, rate: 0.2 },
]
const COUPON: TopupCoupon = {
  mult: 10,
  cap: 500,
  min: 0,
  until: NOW + DAY,
  days: 180,
}

function hedge(over: Partial<Hedge> = {}): Hedge {
  return {
    state: 'open',
    until: NOW + DAY,
    bonus_usd: null,
    paid: null,
    mult: 10,
    cap_usd: 500,
    bonus_days: 180,
    min_pay: 0,
    ...over,
  }
}

describe('topupCoupon', () => {
  test('an open 对冲基金 is a coupon with its numbers', () => {
    expect(topupCoupon(hedge(), NOW)).toEqual(COUPON)
  })

  test('it carries the smallest payment pay-bridge asks for', () => {
    expect(topupCoupon(hedge({ min_pay: 50 }), NOW)).toEqual({
      ...COUPON,
      min: 50,
    })
  })

  test('there is none without a round, or once a top-up has taken it', () => {
    expect(topupCoupon(null, NOW)).toBeNull()
    expect(topupCoupon(undefined, NOW)).toBeNull()
    for (const state of ['paying', 'paid', 'dry', 'expired'] as const) {
      expect(topupCoupon(hedge({ state }), NOW)).toBeNull()
    }
  })

  test('there is none past its last moment', () => {
    expect(topupCoupon(hedge({ until: NOW }), NOW)).toBeNull()
    expect(topupCoupon(hedge({ until: null }), NOW)).toBeNull()
  })

  test('a pay-bridge that does not say the numbers promises nothing', () => {
    expect(topupCoupon(hedge({ mult: null }), NOW)).toBeNull()
    expect(topupCoupon(hedge({ cap_usd: null }), NOW)).toBeNull()
    expect(topupCoupon(hedge({ bonus_days: null }), NOW)).toBeNull()
  })
})

describe('couponPending', () => {
  test('a top-up took it and the bonus is on its way', () => {
    expect(
      couponPending(hedge({ state: 'paying', bonus_usd: 480, paid: 'waiting' }))
    ).toEqual({ bonus: 480, days: 180 })
  })

  test('it is pending before pay-bridge has worked the bonus out', () => {
    expect(
      couponPending(
        hedge({ state: 'paying', bonus_usd: null, paid: 'waiting' })
      )
    ).toEqual({ bonus: null, days: 180 })
  })

  test('nothing is pending when the top-up’s own bonus was larger', () => {
    expect(
      couponPending(hedge({ state: 'paying', bonus_usd: 0, paid: 'none' }))
    ).toBeNull()
  })

  test('nothing is pending before a top-up, or after the bonus arrived', () => {
    expect(couponPending(hedge())).toBeNull()
    expect(
      couponPending(hedge({ state: 'paid', bonus_usd: 480, paid: 'done' }))
    ).toBeNull()
    expect(couponPending(null)).toBeNull()
  })
})

describe('couponQuote', () => {
  const at = (pay: number, first: FirstRule | null = null) =>
    couponQuote(COUPON, quote(pay, 1, TIERS, first))

  test('the bonus is 10 times the payment, the tier bonus counted in', () => {
    expect(at(10)).toEqual({ taken: true, bonus: 100, extra: 99.7 })
    expect(at(20)).toEqual({ taken: true, bonus: 200, extra: 199.4 })
  })

  test('the bonus stops at the cap', () => {
    expect(at(50)).toEqual({ taken: true, bonus: 500, extra: 496 })
    expect(at(500)).toEqual({ taken: true, bonus: 500, extra: 400 })
  })

  test('a payment under the tiers still gets 10 times', () => {
    expect(at(5)).toEqual({ taken: true, bonus: 50, extra: 50 })
  })

  test('a payment whose own bonus is larger takes the coupon for nothing', () => {
    // ¥3000 at 20% is $600 of its own
    expect(at(3000)).toEqual({ taken: true, bonus: 600, extra: 0 })
  })

  test('the 新人礼包 with a larger bonus leaves the coupon', () => {
    const first: FirstRule = { pay: 6, bonus: 100, days: 30, planId: 3 }
    expect(at(6, first)).toEqual({ taken: false, bonus: 100, extra: 0 })
  })

  test('the 新人礼包 with a smaller bonus takes it like any top-up', () => {
    const first: FirstRule = { pay: 6, bonus: 40, days: 30, planId: 3 }
    expect(at(6, first)).toEqual({ taken: true, bonus: 60, extra: 20 })
  })

  test('no amount takes nothing', () => {
    expect(at(0)).toEqual({ taken: false, bonus: 0, extra: 0 })
  })

  test('a payment under the coupon’s smallest leaves it and keeps its own bonus', () => {
    const min50 = { ...COUPON, min: 50 }
    const under = (pay: number) =>
      couponQuote(min50, quote(pay, 1, TIERS, null))
    expect(under(20)).toEqual({ taken: false, bonus: 0.6, extra: 0 })
    expect(under(49)).toEqual({ taken: false, bonus: 1.47, extra: 0 })
    expect(under(50)).toEqual({ taken: true, bonus: 500, extra: 496 })
  })
})

describe('couponFullPay', () => {
  test('the smallest whole payment that reaches the cap', () => {
    expect(couponFullPay(COUPON)).toBe(50)
    expect(couponFullPay({ ...COUPON, cap: 505 })).toBe(51)
    expect(couponFullPay({ ...COUPON, mult: 3, cap: 100 })).toBe(34)
  })

  test('never under the coupon’s smallest payment', () => {
    expect(couponFullPay({ ...COUPON, min: 80 })).toBe(80)
    expect(couponFullPay({ ...COUPON, min: 20 })).toBe(50)
  })
})

describe('couponIsFlat', () => {
  test('every payment that takes it gets all of it', () => {
    expect(couponIsFlat({ ...COUPON, min: 50 })).toBe(true)
    expect(couponIsFlat({ ...COUPON, min: 80 })).toBe(true)
  })

  test('a smaller payment can take part of it', () => {
    expect(couponIsFlat(COUPON)).toBe(false)
    expect(couponIsFlat({ ...COUPON, min: 20 })).toBe(false)
  })
})

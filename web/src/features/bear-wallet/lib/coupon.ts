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
import type { Hedge } from '@/features/wrapped/api'

import type { Quote } from './rules'

/**
 * The 年度奖励's 对冲基金 while a top-up can still take it: one top-up gets
 * `mult` dollars of bonus per yuan paid, `cap` at most, its own tier bonus
 * counted in. pay-bridge sends the part above the tier bonus as a payout of
 * its own, later. With `min` set, only a top-up of that many yuan or more
 * takes it; without, the next top-up does, whatever its size.
 */
export interface TopupCoupon {
  mult: number
  /** Dollars */
  cap: number
  /** Yuan; 0 when any top-up takes it */
  min: number
  /** Unix seconds: a payment made before then takes it */
  until: number
  /** How long the part it adds lasts, in days */
  days: number
}

/** The coupon, when the round holds an open 对冲基金 that says its numbers */
export function topupCoupon(
  hedge: Hedge | null | undefined,
  nowSeconds: number
): TopupCoupon | null {
  if (!hedge || hedge.state !== 'open') return null
  if (!hedge.mult || !hedge.cap_usd || !hedge.bonus_days) return null
  if (!hedge.until || hedge.until <= nowSeconds) return null
  return {
    mult: hedge.mult,
    cap: hedge.cap_usd,
    min: hedge.min_pay,
    until: hedge.until,
    days: hedge.bonus_days,
  }
}

/** The 对冲基金's part of a top-up that took it, while pay-bridge has not sent it */
export interface CouponPending {
  /** Dollars; null until pay-bridge has worked it out */
  bonus: number | null
  days: number | null
}

/** What is still to arrive of a 对冲基金 a top-up has taken, or null */
export function couponPending(
  hedge: Hedge | null | undefined
): CouponPending | null {
  if (!hedge || hedge.state !== 'paying') return null
  // The top-up's own bonus was larger: nothing more comes.
  if (hedge.bonus_usd === 0 || hedge.paid === 'none') return null
  return { bonus: hedge.bonus_usd, days: hedge.bonus_days }
}

export interface CouponQuote {
  /**
   * This payment takes the coupon. A payment under the coupon's smallest,
   * and the 新人礼包 with a larger bonus, leave it for a later top-up.
   */
  taken: boolean
  /** The payment's whole bonus with the coupon, in dollars */
  bonus: number
  /** The coupon's own part: what comes on top of the payment's usual bonus */
  extra: number
}

const cents = (value: number) => Math.round(value * 100) / 100
const EPS = 1e-9

/**
 * What the coupon does to one payment, by pay-bridge's rule: the coupon is
 * worth mult × the yuan charged, the cap at most; the payment keeps its own
 * bonus and the coupon adds the rest. A payment whose own bonus is larger
 * uses the coupon up for nothing.
 */
export function couponQuote(coupon: TopupCoupon, q: Quote): CouponQuote {
  const left = { taken: false, bonus: q.bonus, extra: 0 }
  if (!(q.pay > 0) || q.pay + EPS < coupon.min) return left
  const worth = cents(Math.min(q.pay * coupon.mult, coupon.cap))
  if (q.source === 'first' && q.bonus > worth) return left
  const extra = Math.max(cents(worth - q.bonus), 0)
  return { taken: true, bonus: cents(q.bonus + extra), extra }
}

/** The smallest whole-yuan payment that gets all the coupon gives */
export function couponFullPay(coupon: TopupCoupon): number {
  return Math.max(Math.ceil(coupon.cap / coupon.mult - EPS), coupon.min)
}

/**
 * Every payment that takes the coupon gets all of it: the coupon reads as
 * "pay this much, get that much", with no multiplier to work out.
 */
export function couponIsFlat(coupon: TopupCoupon): boolean {
  return coupon.min > 0 && coupon.min * coupon.mult + EPS >= coupon.cap
}

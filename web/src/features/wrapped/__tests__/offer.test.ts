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
import { afterEach, describe, expect, test } from 'vitest'

import type { WrappedRound, WrappedState } from '../api'
import {
  isOffered,
  knownWithout,
  NONE_TTL_MS,
  noteAnswer,
  OFF_TTL_MS,
  shouldAutoOpen,
  showsRow,
} from '../offer'
import { makeReport } from './fixture'

const NOW = Date.parse('2027-01-02T12:00:00+08:00')
const STATE: WrappedState = {
  eligible: true,
  open: true,
  claim_ends_at: Date.parse('2027-01-08T00:00:00+08:00') / 1000,
  report: makeReport(),
  round: null,
  hedge_terms: null,
}
const NOW_S = NOW / 1000
const DAY_S = 86_400
/** A pick as the scene reads it: 金蛋, picked a day ago, its window open */
const PICKED: WrappedRound = {
  tier: 'p',
  offer: ['dice', 'egg', 'lux'],
  refreshes_left: 0,
  picked: 'egg',
  coin: null,
  dice: null,
  picked_at: NOW_S - DAY_S,
  egg: {
    until: NOW_S + 29 * DAY_S,
    feeds: 1,
    need: 10,
    settled: false,
    payout: null,
  },
  tree: null,
  shop: null,
  paid: null,
  later: [],
  hedge: null,
  until_at: NOW_S + 29 * DAY_S,
  unsettled: true,
}
const at = (over: Partial<Parameters<typeof shouldAutoOpen>[0]>) =>
  shouldAutoOpen({
    state: STATE,
    now: NOW,
    pathname: '/dashboard',
    shown: false,
    ...over,
  })

afterEach(() => window.localStorage.clear())

describe('shouldAutoOpen', () => {
  test('an eligible account on a console page gets the dialog', () => {
    expect(at({})).toBe(true)
  })

  test('once shown in this tab it does not open again', () => {
    expect(at({ shown: true })).toBe(false)
  })

  test('it never opens over the review itself or a sign-in page', () => {
    expect(at({ pathname: '/wrapped' })).toBe(false)
    expect(at({ pathname: '/sign-in' })).toBe(false)
  })

  test('after the claim window it no longer opens', () => {
    expect(at({ now: Date.parse('2027-01-08T00:00:01+08:00') })).toBe(false)
  })

  test('an account that already picked is not asked again', () => {
    expect(at({ state: { ...STATE, round: PICKED } })).toBe(false)
  })
})

describe('isOffered', () => {
  test('an account without a review gets no row', () => {
    expect(isOffered({ ...STATE, eligible: false }, NOW)).toBe(false)
  })
})

describe('showsRow', () => {
  const AFTER = Date.parse('2027-01-08T00:00:01+08:00')
  // picked on 1-07: DD街区 can still be opened until 1-21
  const dd: WrappedRound = {
    ...PICKED,
    tier: 'g',
    offer: ['dd', 'bet', 'tree'],
    picked: 'dd',
    egg: null,
    shop: {
      open_until: AFTER / 1000 + 13 * DAY_S,
      ends_at: null,
      rebate: null,
    },
    until_at: AFTER / 1000 + 13 * DAY_S,
    unsettled: false,
  }

  test('a pick keeps the row after the claim window, while its window is open', () => {
    expect(isOffered({ ...STATE, round: dd }, AFTER)).toBe(false)
    expect(showsRow({ ...STATE, round: dd }, AFTER)).toBe(true)
  })

  test('once the last window is over and all is settled, the row goes', () => {
    const later = (dd.until_at + 1) * 1000
    expect(showsRow({ ...STATE, round: dd }, later)).toBe(false)
  })

  test('a payout still being sent keeps the row past its window', () => {
    const later = (dd.until_at + 1) * 1000
    const round = { ...dd, unsettled: true }
    expect(showsRow({ ...STATE, round }, later)).toBe(true)
  })

  test('no pick: the row ends with the claim window', () => {
    expect(showsRow(STATE, NOW)).toBe(true)
    expect(showsRow(STATE, AFTER)).toBe(false)
  })
})

describe('knownWithout', () => {
  test('an account without a review is not asked again for half a day', () => {
    noteAnswer(7, { ...STATE, eligible: false }, NOW)
    expect(knownWithout(7, NOW + 60_000)).toBe(true)
    expect(knownWithout(7, NOW + NONE_TTL_MS + 1)).toBe(false)
    expect(knownWithout(8, NOW)).toBe(false)
  })

  test('the feature off or not open to the account yet is asked again soon', () => {
    const off: WrappedState = { ...STATE, eligible: false, off: true }
    noteAnswer(7, off, NOW)
    expect(knownWithout(7, NOW + 60_000)).toBe(true)
    expect(knownWithout(7, NOW + OFF_TTL_MS + 1)).toBe(false)
  })

  test('an answer with something to show clears what was remembered', () => {
    noteAnswer(7, { ...STATE, eligible: false }, NOW)
    noteAnswer(7, STATE, NOW + 1)
    expect(knownWithout(7, NOW + 2)).toBe(false)
  })

  test('a 401 changes nothing either way', () => {
    noteAnswer(7, { ...STATE, eligible: false, unauthorized: true }, NOW)
    expect(knownWithout(7, NOW + 1)).toBe(false)
  })

  test('a pick still going after the claim window is not remembered as nothing', () => {
    const AFTER = Date.parse('2027-01-08T00:00:01+08:00')
    noteAnswer(7, { ...STATE, round: PICKED }, AFTER)
    expect(knownWithout(7, AFTER + 1)).toBe(false)
  })
})

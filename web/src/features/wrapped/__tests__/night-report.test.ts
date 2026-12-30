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

import { nightReport } from '../night/report'
import { makeReport } from './fixture'

/** A moment in Taipei time (UTC+8), as ms since the epoch */
const tpe = (s: string) => Date.parse(`${s}+08:00`)

/** pay-bridge's days: every day from the first call to the year's last */
function days(from: string, calls: Record<string, number>) {
  const out = []
  for (let t = Date.parse(`${from}T00:00:00Z`); ; t += 864e5) {
    const date = new Date(t).toISOString().slice(0, 10)
    out.push({ date, requests: calls[date] ?? 0, tokens: 0 })
    if (date === '2026-12-31') return out
  }
}

describe('the tickets’ record from pay-bridge’s report', () => {
  const report = makeReport({
    firstRequest: { date: '2026-11-01', time: '21:08', model: 'gpt-5.5' },
    daily: days('2026-11-01', { '2026-11-01': 5, '2026-11-20': 7 }),
    biggestRequest: { tokens: 9_000, model: 'gpt-5.5', date: '2026-11-20' },
  })

  test('the fields the design page drew from keep their meaning', () => {
    const r = nightReport(report, tpe('2026-12-30T15:30:00'))
    expect(r.title).toBe('老熟客')
    expect(r.models).toBe(2)
    expect(r.model).toEqual({
      name: 'gpt-5.5',
      requests: 2_000,
      tokens: 4_200_000,
      days: 28,
    })
    expect(r.peak).toEqual({ date: '2026-11-20', requests: 180 })
    expect(r.firstRequest).toEqual(report.firstRequest)
    expect(r.latestCall).toEqual(report.latestCall)
  })

  test('the days run from the first call to today, not to the year’s end', () => {
    const r = nightReport(report, tpe('2026-12-30T15:30:00'))
    expect(r.through).toBe('2026-12-30')
    expect(r.daily).toHaveLength(60)
    expect(r.daily[0]).toBe(5)
    expect(r.daily[19]).toBe(7)
    expect(r.clock).toEqual({ date: '2026-12-30', hour: 15, final: false })
  })

  test('in the first quarter of an hour, the hour before still counts as coming in', () => {
    const r = nightReport(report, tpe('2026-12-30T15:10:00'))
    expect(r.clock.hour).toBe(14)
    // just past midnight the day before is still the record's last
    expect(nightReport(report, tpe('2026-12-31T00:05:00')).through).toBe(
      '2026-12-30'
    )
  })

  test('once the year is over, the record ends on its last day and is final', () => {
    const r = nightReport(report, tpe('2027-01-03T09:00:00'))
    expect(r.through).toBe('2026-12-31')
    expect(r.daily).toHaveLength(61)
    expect(r.clock.final).toBe(true)
  })

  test('a clock that runs behind still shows the last day with calls', () => {
    const r = nightReport(report, tpe('2026-11-10T12:00:00'))
    expect(r.through).toBe('2026-11-20')
    expect(r.daily).toHaveLength(20)
  })

  test('the largest request is told only to an account of one active day', () => {
    expect(nightReport(report, tpe('2026-12-30T15:30:00')).biggest).toBe(
      undefined
    )
    const one = makeReport({
      activeDays: 1,
      firstRequest: { date: '2026-12-30', time: '10:08', model: 'gpt-6-sol' },
      daily: days('2026-12-30', { '2026-12-30': 14 }),
      biggestRequest: {
        tokens: 208_168,
        model: 'gpt-6.1-sol',
        date: '2026-12-30',
      },
    })
    const r = nightReport(one, tpe('2026-12-30T15:30:00'))
    expect(r.biggest).toEqual({ tokens: 208_168, model: 'gpt-6.1-sol' })
    // one day of record: the calendar turns to that day's hours
    expect(r.daily).toEqual([14])
  })

  test('an account the report gives no title is a 小熊伙伴', () => {
    const r = nightReport(
      makeReport({ title: null }),
      tpe('2026-12-30T15:30:00')
    )
    expect(r.title).toBe('小熊伙伴')
  })
})

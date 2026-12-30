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

import { nightReport, type NightReport } from '../night/report'
import { createTickets } from '../night/tickets.js'
import { makeReport } from './fixture'

const tpe = (s: string) => Date.parse(`${s}+08:00`)
// the layout and the words need no canvas: nothing here is drawn
const kit = createTickets({
  fonts: {},
  images: { curve: '', dusk: '', dawn: '' },
  mark: '',
})

/** pay-bridge's days to the year's end, with calls on each up to until */
function days(from: string, every: number, until = '2026-12-31') {
  const out = []
  for (let t = Date.parse(`${from}T00:00:00Z`); ; t += 864e5) {
    const date = new Date(t).toISOString().slice(0, 10)
    out.push({ date, requests: date <= until ? every : 0, tokens: 0 })
    if (date === '2026-12-31') return out
  }
}

function record(from: string, at: string): NightReport {
  return nightReport(
    makeReport({
      firstRequest: { date: from, time: '09:00', model: 'gpt-5.5' },
      daily: days(from, 3, at.slice(0, 10)),
    }),
    tpe(at)
  )
}

describe('the train-window calendar', () => {
  test('a record from mid October to the year’s end fits on the page', () => {
    const data = kit.calendarData(record('2026-10-17', '2027-01-02T00:00:00'))
    // 10-17…20, 10-21…31, three cars each in November and December
    expect(data.rows.map((r) => r.length)).toEqual([
      4, 11, 10, 10, 10, 10, 10, 11,
    ])
    expect(data.cols).toBe(11)
    for (const d of data.days) {
      expect(d.x - d.w / 2).toBeGreaterThanOrEqual(89)
      expect(d.x + d.w / 2).toBeLessThanOrEqual(569.0001)
      expect(d.y).toBeGreaterThanOrEqual(196)
      expect(d.y).toBeLessThanOrEqual(586)
    }
    // the cars stay apart: a car is 49 of its units high, a unit w/48
    expect(data.dy).toBeGreaterThan((49 * data.days[0].w) / 48)
    // every day once, in order
    expect(data.days.map((d) => d.i)).toEqual(data.days.map((_, i) => i))
  })

  test('the design page’s own layout stays for a record that fits it', () => {
    const data = kit.calendarData(record('2026-10-27', '2026-12-30T15:30:00'))
    expect(data.cols).toBe(10)
    expect(data.dy).toBe(65)
    expect(data.days[0].w).toBe(48)
  })

  test('today is 暂计 until the year is over', () => {
    const live = kit.calendarData(record('2026-12-01', '2026-12-30T15:30:00'))
    expect(live.days.filter((d) => d.partial).map((d) => d.date)).toEqual([
      '12 月 30 日',
    ])
    const final = kit.calendarData(record('2026-12-01', '2027-01-01T09:00:00'))
    expect(final.days.some((d) => d.partial || d.pending)).toBe(false)
  })

  test('one day of record shows its hours; the hours to come are 尚未统计', () => {
    const r = nightReport(
      makeReport({
        activeDays: 1,
        firstRequest: { date: '2026-12-30', time: '10:08', model: 'gpt-6-sol' },
        daily: days('2026-12-30', 14, '2026-12-30'),
        hours: Array.from(
          { length: 24 },
          (_, h) => ({ 10: 10, 16: 2 })[h] ?? 0
        ),
      }),
      tpe('2026-12-30T15:30:00')
    )
    const data = kit.calendarData(r)
    expect(data.hourly).toBe(true)
    const at = (h: number) => data.days[h]
    expect(at(10).partial || at(10).pending).toBe(false)
    expect(at(15).partial).toBe(true)
    expect(at(17).pending).toBe(true)
    // calls the report already holds are never 尚未统计
    expect(at(16).pending).toBe(false)
    expect(at(16).partial).toBe(true)
  })
})

describe('the 年度称号 ticket', () => {
  const back = (title: string) =>
    kit.description(
      { ...record('2026-11-01', '2026-12-30T15:30:00'), title },
      5,
      true
    )
  test('each title is told with the figure that earned it', () => {
    expect(back('守夜人')).toContain('凌晨五点前有调用 9 天')
    expect(back('冲刺手')).toContain('单日最高 180 次')
    expect(back('周末党')).toContain('周末调用占 30%')
    expect(back('老熟客')).toContain('全年调用 2,400 次')
  })
})

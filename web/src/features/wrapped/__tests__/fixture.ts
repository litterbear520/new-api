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
import type { WrappedReport } from '../api'

const rank = (place: number, of = 40) => ({
  value: of - place,
  beat: 1 - place / of,
  place,
  of,
})

/** A made-up account's year: no real figures */
export function makeReport(over: Partial<WrappedReport> = {}): WrappedReport {
  const daily = Array.from({ length: 30 }, (_, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    requests: 40 + i * 3,
    tokens: 90_000 + i * 4_000,
  }))
  const model = { name: 'gpt-5.5', family: 'gpt', tokens: 4_200_000, days: 28 }
  return {
    name: '测试小熊',
    userNumber: 12,
    since: '2026-11-01',
    lastRequest: '2026-11-30 21:10',
    requests: 2_400,
    tokens: 5_100_000,
    streak: 17,
    peakHour: 22,
    hours: Array.from({ length: 24 }, (_, h) => (h === 22 ? 300 : 60)),
    nightShare: 0.12,
    weekendShare: 0.3,
    busiestDay: { date: '2026-11-20', requests: 180, tokens: 400_000 },
    daily,
    models: [model, { ...model, name: 'claude-opus-5', family: 'claude' }],
    mainModel: model,
    money: { spentCny: 48, paidCny: 60, officialCny: 900, savedCny: 852 },
    ranks: {
      requests: rank(6),
      tokens: rank(5),
      peakDay: rank(8),
      streak: rank(9),
      models: rank(4),
      nightShare: rank(12),
      weekendShare: rank(10),
    },
    site: { share: 0.04 },
    title: { id: 'regular', name: '老熟客' },
    ...over,
  }
}

/** pay-bridge's {wrapped} for that account, with the given round and payouts */
export function makeWire(over: Record<string, unknown> = {}) {
  return {
    wrapped: {
      eligible: true,
      open: true,
      starts_at: 0,
      ends_at: 1_799_337_600,
      days: 30,
      plan_id: 9,
      report: makeReport(),
      round: null,
      grants: [],
      ...over,
    },
  }
}

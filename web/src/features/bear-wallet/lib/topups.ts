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
import type { TopupRecord } from '@/features/wallet/types'

/** The status filter of 充值记录; New API's expired orders show as closed */
export const ORDER_FILTERS = ['all', 'success', 'pending', 'closed'] as const
export type OrderFilter = (typeof ORDER_FILTERS)[number]

export function orderGroup(record: TopupRecord): Exclude<OrderFilter, 'all'> {
  if (record.status === 'success') return 'success'
  if (record.status === 'pending') return 'pending'
  return 'closed'
}

export function filterOrders(
  records: TopupRecord[],
  filter: OrderFilter
): TopupRecord[] {
  if (filter === 'all') return records
  return records.filter((record) => orderGroup(record) === filter)
}

/** Yuan paid and orders credited, over the credited orders only */
export function paidTotal(records: TopupRecord[]): {
  paid: number
  count: number
} {
  let paid = 0
  let count = 0
  for (const record of records) {
    if (record.status !== 'success') continue
    paid += Number(record.money) || 0
    count += 1
  }
  return { paid: Math.round(paid * 100) / 100, count }
}

/** Each order once: one placed between two page reads shifts the next page */
export function uniqueById(records: TopupRecord[]): TopupRecord[] {
  const seen = new Set<number>()
  return records.filter((record) => {
    if (seen.has(record.id)) return false
    seen.add(record.id)
    return true
  })
}

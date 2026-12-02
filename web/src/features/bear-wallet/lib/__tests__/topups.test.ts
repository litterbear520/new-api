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

import type { TopupRecord } from '@/features/wallet/types'

import { filterOrders, orderGroup, paidTotal, uniqueById } from '../topups'

function order(over: Partial<TopupRecord>): TopupRecord {
  return {
    id: 1,
    user_id: 7,
    amount: 10,
    money: 10,
    trade_no: 'USR7NOa',
    payment_method: 'alipay',
    create_time: 1,
    status: 'success',
    ...over,
  }
}

const paid = order({ id: 1, money: 10.1 })
const unpaid = order({ id: 2, status: 'pending', money: 50 })
const expired = order({ id: 3, status: 'expired', money: 20 })
const paidToo = order({ id: 4, money: 0.2 })
const all = [paid, unpaid, expired, paidToo]

describe('orderGroup', () => {
  test('an expired order counts as closed', () => {
    expect(orderGroup(expired)).toBe('closed')
    expect(orderGroup(unpaid)).toBe('pending')
    expect(orderGroup(paid)).toBe('success')
  })
})

describe('filterOrders', () => {
  test('all keeps every order in its order', () => {
    expect(filterOrders(all, 'all')).toEqual(all)
  })

  test('each status keeps only its own orders', () => {
    expect(filterOrders(all, 'success')).toEqual([paid, paidToo])
    expect(filterOrders(all, 'pending')).toEqual([unpaid])
    expect(filterOrders(all, 'closed')).toEqual([expired])
  })
})

describe('paidTotal', () => {
  test('adds up credited orders only, to the cent', () => {
    expect(paidTotal(all)).toEqual({ paid: 10.3, count: 2 })
  })

  test('no orders, nothing paid', () => {
    expect(paidTotal([])).toEqual({ paid: 0, count: 0 })
  })
})

describe('uniqueById', () => {
  test('keeps the first copy of an order read twice', () => {
    expect(uniqueById([paid, unpaid, { ...paid, money: 99 }])).toEqual([
      paid,
      unpaid,
    ])
  })
})

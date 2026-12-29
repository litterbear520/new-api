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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { knownWithout, NONE_TTL_MS, OFF_TTL_MS } from '../offer'
import { useWrapped } from '../use-wrapped'
import { makeWire } from './fixture'

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

const UID = 41

function load(status: number, data: unknown) {
  vi.mocked(api.get).mockResolvedValue({ status, data })
  const client = new QueryClient()
  const wrapper = (props: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
  )
  return renderHook(() => useWrapped(UID), { wrapper })
}

afterEach(() => {
  vi.mocked(api.get).mockReset()
  window.localStorage.clear()
})

describe('useWrapped', () => {
  test('the feature off (or not open to the account yet) is asked again within minutes', async () => {
    const { result } = load(200, { wrapped: null })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(knownWithout(UID, Date.now())).toBe(true)
    expect(knownWithout(UID, Date.now() + OFF_TTL_MS + 1)).toBe(false)
  })

  test('an account without a review is remembered for half a day', async () => {
    const { result } = load(200, makeWire({ eligible: false, report: null }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(knownWithout(UID, Date.now() + OFF_TTL_MS + 1)).toBe(true)
    expect(knownWithout(UID, Date.now() + NONE_TTL_MS + 1)).toBe(false)
  })

  test('a visit with a review clears what an earlier answer left', async () => {
    window.localStorage.setItem(
      `wrapped26:none:${UID}`,
      String(Date.now() + 1e6)
    )
    // its claim window still open, whatever day the test runs on
    const ends = Math.floor(Date.now() / 1000) + 86_400
    const { result } = load(200, makeWire({ ends_at: ends }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(knownWithout(UID, Date.now())).toBe(false)
  })

  test('a 401 shows nothing but is not remembered: the session may be renewed', async () => {
    const { result } = load(401, { wrapped: null })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.eligible).toBe(false)
    expect(knownWithout(UID, Date.now())).toBe(false)
  })
})

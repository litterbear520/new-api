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
import { render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { loadWrapped, wrappedKey } from '../api'
import { WrappedPage } from '../components/wrapped-page'
import { makeWire } from './fixture'

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@tanstack/react-router', () => ({
  Link: (props: { children: ReactNode; to: string }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))
vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (pick: (s: unknown) => unknown) =>
    pick({ auth: { user: { id: 41 } } }),
}))
vi.mock('../components/night-scene', () => ({
  NightScene: () => <div>pack</div>,
}))

const NONE = '这个账号没有 2026 年度回顾'
const OFF = '2026 年度回顾暂未开放'

function page(client = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <WrappedPage />
    </QueryClientProvider>
  )
}

afterEach(() => {
  vi.mocked(api.get).mockReset()
  window.localStorage.clear()
})

describe('/wrapped without a pack', () => {
  test('the feature off, or not open to the account yet, says it is not open', async () => {
    vi.mocked(api.get).mockResolvedValue({
      status: 200,
      data: { wrapped: null },
    })
    page()
    expect(await screen.findByText(OFF)).toBeTruthy()
    expect(screen.queryByText(NONE)).toBeNull()
  })

  test('only an account the server says has no review is told so', async () => {
    vi.mocked(api.get).mockResolvedValue({
      status: 200,
      data: makeWire({ eligible: false, report: null }),
    })
    page()
    expect(await screen.findByText(NONE)).toBeTruthy()
  })

  test('a 401 takes the app’s sign-in way, and is never told it has no review', async () => {
    // the console's quiet request met a 401 first
    vi.mocked(api.get).mockResolvedValue({ status: 401, data: {} })
    const client = new QueryClient()
    client.setQueryData(wrappedKey(41), await loadWrapped())
    vi.mocked(api.get).mockClear()
    // the page asks again the usual way: the app renews the session or signs in
    vi.mocked(api.get).mockReturnValue(new Promise(() => undefined))
    page(client)
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1))
    const config = vi.mocked(api.get).mock.calls[0][1] as {
      skipAuthRefresh: boolean
      skipErrorHandler: boolean
      validateStatus: (s: number) => boolean
    }
    expect(config.skipAuthRefresh).toBe(false)
    expect(config.skipErrorHandler).toBe(false)
    expect(config.validateStatus(401)).toBe(false)
    expect(config.validateStatus(200)).toBe(true)
    expect(screen.queryByText(NONE)).toBeNull()
    expect(screen.queryByText(OFF)).toBeNull()
  })

  test('the tab’s title is the review’s while the page is open', async () => {
    vi.mocked(api.get).mockResolvedValue({
      status: 200,
      data: { wrapped: null },
    })
    document.title = '小熊API'
    const view = page()
    expect(document.title).toBe('2026 年度回顾 · 小熊API')
    // the console sets its own title when its status loads: it is put back
    document.title = '控制台'
    await waitFor(() => expect(document.title).toBe('2026 年度回顾 · 小熊API'))
    view.unmount()
    expect(document.title).toBe('小熊API')
  })
})

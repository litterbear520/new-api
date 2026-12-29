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
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { walletKeys } from '@/features/bear-wallet/constants'
import { api } from '@/lib/api'

import { parseState, wrappedKey, type WrappedState } from '../api'
import { RewardOverlay } from '../components/reward-overlay'
import { useWrapped } from '../use-wrapped'
import { makeWire } from './fixture'

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@tanstack/react-router', () => ({
  Link: (props: { children: ReactNode; to: string }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))

const UID = 12
const NOW = Date.parse('2027-01-03T12:00:00+08:00')
const S = NOW / 1000
const DAY = 86_400
const GOLD = { tier: 'gold', offers: ['dd', 'tree', 'bet'], refreshed: false }

/** The tree, picked a day ago, with its use days and the $5 at the pick */
const treeWire = (days: number, credit: string, over = {}) =>
  makeWire({
    round: {
      ...GOLD,
      refreshed: true,
      pick: 'tree',
      picked_at: S - DAY,
      tree: { until: S + 29 * DAY, days, max: 20, settled: false },
      ...over,
    },
    grants: [
      { kind: 'credit', seq: 0, due_at: S - DAY, amount: 5, state: credit },
    ],
  })
const ddWire = (shop: object) =>
  makeWire({
    round: { ...GOLD, refreshed: true, pick: 'dd', picked_at: S - DAY, shop },
  })

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true })
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})
afterEach(() => {
  vi.mocked(api.get).mockReset()
  vi.mocked(api.post).mockReset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** The overlay as the page has it: its state is the shared cache's */
function Page(props: { open: boolean }) {
  const { data } = useWrapped(UID)
  if (!data) return null
  return (
    <RewardOverlay uid={UID} state={data} open={props.open} onClose={vi.fn()} />
  )
}
function mountPage(first: unknown) {
  const client = new QueryClient()
  client.setQueryData<WrappedState>(wrappedKey(UID), parseState(first))
  const ui = (open: boolean) => (
    <QueryClientProvider client={client}>
      <Page open={open} />
    </QueryClientProvider>
  )
  const view = render(ui(true))
  const panel = () =>
    view.container.querySelector('[data-r="rbody"]')?.textContent ?? ''
  return {
    client,
    view,
    panel,
    reopen: async () => {
      view.rerender(ui(false))
      await act(() => vi.advanceTimersByTimeAsync(400))
      view.rerender(ui(true))
      await act(() => vi.advanceTimersByTimeAsync(400))
    },
  }
}
const answer = (status: number, data: unknown) => ({ status, data })

describe('RewardOverlay', () => {
  test('a state that changed while closed shows once reopened', async () => {
    const client = new QueryClient()
    const panel = (open: boolean, days: number) => (
      <QueryClientProvider client={client}>
        <RewardOverlay
          open={open}
          uid={UID}
          onClose={vi.fn()}
          state={parseState(treeWire(days, days ? 'done' : 'paying'))}
        />
      </QueryClientProvider>
    )
    const view = render(panel(true, 0))
    const text = () =>
      view.container.querySelector('[data-r="rbody"]')?.textContent ?? ''
    expect(text()).toContain('发放中 · 使用日 0/20')
    view.rerender(panel(false, 0))
    view.rerender(panel(true, 3))
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(text()).toContain('已到账 · 使用日 3/20')
  })

  test('reopening reads the state again: a later payout, and the wallet with it', async () => {
    const page = mountPage(treeWire(0, 'paying'))
    const invalidate = vi.spyOn(page.client, 'invalidateQueries')
    expect(page.panel()).toContain('发放中 · 使用日 0/20')
    vi.mocked(api.get).mockResolvedValue(answer(200, treeWire(3, 'done')))
    await page.reopen()
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(page.panel()).toContain('已到账 · 使用日 3/20')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: walletKeys.all })
  })

  test('reopening reads the state again: a pick made in another tab', async () => {
    const page = mountPage(makeWire({ round: GOLD }))
    await act(() => vi.advanceTimersByTimeAsync(6000))
    vi.mocked(api.get).mockResolvedValue(answer(200, treeWire(0, 'done')))
    await page.reopen()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(page.panel()).toContain('摇钱树')
  })

  test('reopening reads the state again: offers refreshed in another tab', async () => {
    const page = mountPage(makeWire({ round: GOLD }))
    await act(() => vi.advanceTimersByTimeAsync(6000))
    const names = () =>
      [...page.view.container.querySelectorAll('[data-r="table"] .card .name')]
        .slice(0, 3)
        .map((n) => n.textContent)
    expect(names()).toEqual(['DD街区', '摇钱树', '黄金赌约'])
    vi.mocked(api.get).mockResolvedValue(
      answer(
        200,
        makeWire({
          round: {
            ...GOLD,
            refreshed: true,
            offers: ['greed', 'bet', 'credit33'],
          },
        })
      )
    )
    await page.reopen()
    expect(names()).toEqual(['贪财', '黄金赌约', '获得 33 刀'])
  })

  test('a step that lands while the reopened state is read wins over it', async () => {
    const page = mountPage(ddWire({ open_until: S + 13 * DAY, ends_at: null }))
    let readBack!: (v: unknown) => void
    vi.mocked(api.get).mockReturnValue(
      new Promise((resolve) => (readBack = resolve))
    )
    await page.reopen()
    vi.mocked(api.post).mockResolvedValue(
      answer(200, {
        result: 'opened',
        ...ddWire({
          open_until: S + 13 * DAY,
          opened_at: S,
          ends_at: S + 2 * DAY,
        }),
      })
    )
    fireEvent.click(screen.getByRole('button', { name: '开店' }))
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(page.panel()).toContain('1 折进行中')
    // the read sent before 开店 answered comes back with the shop unopened
    readBack(answer(200, ddWire({ open_until: S + 13 * DAY, ends_at: null })))
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(page.panel()).toContain('1 折进行中')
    expect(
      page.client.getQueryData<WrappedState>(wrappedKey(UID))?.round?.shop
        ?.ends_at
    ).toBe(S + 2 * DAY)
  })

  test('a draw refused as closed says so, with nothing to retry', async () => {
    vi.mocked(api.post).mockResolvedValue(
      answer(409, { result: 'closed', wrapped: null })
    )
    mountPage(makeWire({ round: null, open: false }))
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(screen.getByRole('alert').textContent).toContain('年度奖励已截止')
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
  })
})

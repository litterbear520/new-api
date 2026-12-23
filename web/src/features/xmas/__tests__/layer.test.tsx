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
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { useDarkSiteBar } from '@/components/site-bar/store'
import { walletKeys } from '@/features/bear-wallet/constants'
import { api } from '@/lib/api'
import { useAuthStore, type AuthUser } from '@/stores/auth-store'

import { GiftButton } from '../gift-button'
import { Layer } from '../layer'
import { SantaHat } from '../santa-hat'
import { mayInterrupt, SNOW_KEY, wearsHat } from '../season'
import { setGift, snowWanted, useXmasStore } from '../store'

const USER: AuthUser = {
  id: 7,
  username: 'bear',
  display_name: '小熊',
  role: 1,
  quota: 0,
  used_quota: 0,
  request_count: 0,
}

const OPEN = { amount: 88, days: 30, plan_id: 4, state: 'open', ends_at: 9 }
const CLAIMED = { ...OPEN, state: 'claimed', expires_at: 1_800_000_000 }
const BOTH = { decor: true, gift: true }

type Reply = Awaited<ReturnType<typeof api.get>>
const reply = (status: number, data: unknown) => ({ status, data }) as Reply

function NightPage() {
  useDarkSiteBar()
  return <h1>night</h1>
}

async function renderLayer(
  path: string,
  season = BOTH
): Promise<{ go: (to: string) => Promise<void>; client: QueryClient }> {
  const root = createRootRoute({
    component: () => (
      <>
        <GiftButton />
        <Outlet />
        <Layer season={season} />
      </>
    ),
  })
  const page = (at: string, component = () => <h1>{at}</h1>) =>
    createRoute({ getParentRoute: () => root, path: at, component })
  // the console's pages hang under this one, as in the real route tree
  const signedIn = createRoute({
    getParentRoute: () => root,
    id: '_authenticated',
  })
  const router = createRouter({
    routeTree: root.addChildren([
      page('/', NightPage),
      page('/dashboard'),
      page('/wallet'),
      page('/draw'),
      page('/sign-in'),
      signedIn.addChildren([
        createRoute({
          getParentRoute: () => signedIn,
          path: '/keys',
          component: () => <h1>keys</h1>,
        }),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await router.load()
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return { go: (to) => act(() => router.navigate({ to })), client }
}

const dialog = () => screen.findByRole('dialog', {}, { timeout: 3000 })

beforeEach(async () => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  setGift(null)
  useXmasStore.setState({ snowing: true })
  await i18next.changeLanguage('en')
  useAuthStore.getState().auth.setUser(USER)
})

afterEach(() => {
  vi.restoreAllMocks()
  useAuthStore.getState().auth.setUser(null)
})

describe('the gift', () => {
  test('opens by itself once, is claimed, and leads to the wallet', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(reply(200, { gift: OPEN }))
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue(reply(200, { result: 'claimed', gift: CLAIMED }))
    await renderLayer('/dashboard')

    const card = await dialog()
    expect(card).toHaveAttribute('data-state', 'idle')
    expect(screen.getByText('Merry Christmas')).toBeInTheDocument()
    const main = screen.getByRole('button', { name: 'Open the gift' })
    await waitFor(() => expect(main).toHaveFocus())

    await userEvent.click(main)
    expect(card).toHaveAttribute('data-state', 'opening')
    expect(
      screen.getByRole('button', { name: 'Opening the gift' })
    ).toBeDisabled()

    expect(
      await screen.findByText('$88 is in your wallet', {}, { timeout: 3000 })
    ).toBeInTheDocument()
    expect(card).toHaveAttribute('data-state', 'open')
    expect(
      screen.getByText(/in your credit with an expiry date until/)
    ).toBeInTheDocument()
    expect(post).toHaveBeenCalledTimes(1)
    expect(useXmasStore.getState().gift?.state).toBe('claimed')

    await userEvent.click(screen.getByRole('link', { name: 'See the wallet' }))
    expect(await screen.findByText('/wallet')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // claimed: nothing left in the bar to open
    expect(screen.queryByRole('button', { name: 'Christmas gift' })).toBeNull()
  })

  test('closed without claiming, it waits in the bar and stays shut', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(reply(200, { gift: OPEN }))
    const post = vi.spyOn(api, 'post')
    const { go } = await renderLayer('/dashboard')
    await dialog()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(post).not.toHaveBeenCalled()
    // the bar's button moves once, to show where the gift waits
    expect(
      screen.getByRole('button', { name: 'Christmas gift' })
    ).toHaveAttribute('data-xm-nudge')

    // another page in the same tab: no second interruption
    await go('/wallet')
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(screen.queryByRole('dialog')).toBeNull()

    await userEvent.click(
      screen.getByRole('button', { name: 'Christmas gift' })
    )
    expect(await dialog()).toHaveAttribute('data-state', 'idle')
  })

  test('opened from the bar first, it does not open by itself afterwards', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(reply(200, { gift: OPEN }))
    await renderLayer('/dashboard')
    // faster than the moment it would have opened by itself
    await userEvent.click(
      await screen.findByRole('button', { name: 'Christmas gift' })
    )
    await dialog()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await new Promise((resolve) => setTimeout(resolve, 3000))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('no answer at first is asked again, not taken for "no gift"', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValueOnce(reply(502, { gift: null, message: 'unavailable' }))
      .mockResolvedValue(reply(200, { gift: OPEN }))
    await renderLayer('/dashboard')
    expect(
      await screen.findByRole('dialog', {}, { timeout: 8000 })
    ).toBeInTheDocument()
    expect(get).toHaveBeenCalledTimes(2)
  }, 15_000)

  test('opened in another tab, it leaves this one when the tab comes back', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(reply(200, { gift: OPEN }))
    await renderLayer('/dashboard')
    await dialog()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(
      screen.getByRole('button', { name: 'Christmas gift' })
    ).toBeInTheDocument()

    window.localStorage.setItem(
      'xmas26:gift:7',
      JSON.stringify({ state: 'claimed', at: Date.now() })
    )
    const later = Date.now() + 31_000
    vi.spyOn(Date, 'now').mockReturnValue(later)
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Christmas gift' })
      ).toBeNull()
    )
  })

  test('opened in another tab, this one follows at once and refreshes the wallet', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(reply(200, { gift: OPEN }))
    const { client } = await renderLayer('/dashboard')
    await dialog()
    const subscriptions = [...walletKeys.all, 'subscriptions']
    client.setQueryData(subscriptions, [])

    // what the other tab's claim leaves behind, and how this tab hears of it
    window.localStorage.setItem(
      'xmas26:gift:7',
      JSON.stringify({ state: 'claimed', at: Date.now() })
    )
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'xmas26:gift:7' })
      )
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Christmas gift' })).toBeNull()
    expect(client.getQueryState(subscriptions)?.isInvalidated).toBe(true)
  })

  test('a failed try says so and can be repeated', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(reply(200, { gift: OPEN }))
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValueOnce(reply(502, { result: 'unavailable', gift: null }))
      .mockResolvedValueOnce(reply(200, { result: 'already', gift: CLAIMED }))
    await renderLayer('/dashboard')
    await dialog()
    await userEvent.click(screen.getByRole('button', { name: 'Open the gift' }))
    expect(
      await screen.findByText(
        'The gift did not open. Try again',
        {},
        { timeout: 3000 }
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'idle')
    expect(
      screen.getByText('The gift did not open. Try again')
    ).toHaveAttribute('data-tone', 'warn')

    await userEvent.click(screen.getByRole('button', { name: 'Open the gift' }))
    expect(
      await screen.findByText('$88 is in your wallet', {}, { timeout: 3000 })
    ).toBeInTheDocument()
    expect(post).toHaveBeenCalledTimes(2)
  })

  test('a gift that has ended says so and leaves the bar', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(reply(200, { gift: OPEN }))
    vi.spyOn(api, 'post').mockResolvedValue(
      reply(409, { result: 'closed', gift: null })
    )
    await renderLayer('/dashboard')
    await dialog()
    await userEvent.click(screen.getByRole('button', { name: 'Open the gift' }))
    expect(
      await screen.findByText(
        'This gift cannot be opened now',
        {},
        { timeout: 3000 }
      )
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Christmas gift' })).toBeNull()
  })

  test('does not interrupt signing in; it opens on the next page', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(reply(200, { gift: OPEN }))
    const { go } = await renderLayer('/sign-in')
    expect(
      await screen.findByRole('button', { name: 'Christmas gift' })
    ).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(screen.queryByRole('dialog')).toBeNull()
    await go('/dashboard')
    expect(await dialog()).toBeInTheDocument()
  })

  test('nothing shows without a gift, signed out, or after the season', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue(reply(200, { gift: null }))
    await renderLayer('/dashboard')
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Christmas gift' })).toBeNull()
  })

  test('asks nobody when signed out or once the gift season is over', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue(reply(200, { gift: OPEN }))
    await renderLayer('/dashboard', { decor: true, gift: false })
    useAuthStore.getState().auth.setUser(null)
    await renderLayer('/dashboard')
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(get).not.toHaveBeenCalled()
  })

  test('pages in the middle of something are left alone', () => {
    for (const path of ['/', '/dashboard', '/wallet', '/chat/1', '/users']) {
      expect(mayInterrupt(path)).toBe(true)
    }
    for (const path of [
      '/sign-in',
      '/sign-up',
      '/setup',
      '/oauth/github',
      '/reset',
      '/user/reset',
    ]) {
      expect(mayInterrupt(path)).toBe(false)
    }
  })
})

describe('the sky', () => {
  beforeEach(() => {
    vi.spyOn(api, 'get').mockResolvedValue(reply(200, { gift: null }))
  })

  test('snows on every page, with the sleigh over the night pages', async () => {
    const { go } = await renderLayer('/')
    expect(document.querySelectorAll('.xm-drift')).toHaveLength(3)
    // twelve flakes a depth, each with its twin one screen up
    expect(document.querySelectorAll('.xm-snow')).toHaveLength(72)
    expect(document.querySelector('.xm-sleigh')).not.toBeNull()
    expect(document.querySelector('.xm-sky')).toHaveAttribute(
      'aria-hidden',
      'true'
    )
    expect(document.querySelector('.xm-sky')).toHaveAttribute('data-night')

    await go('/dashboard')
    expect(document.querySelectorAll('.xm-snow')).toHaveLength(72)
    expect(document.querySelector('.xm-sleigh')).toBeNull()
    expect(document.querySelector('.xm-sky')).not.toHaveAttribute('data-night')
    expect(
      screen.getByRole('button', { name: 'Stop the snow' })
    ).not.toHaveAttribute('data-night')
  })

  test('leaves the page where pictures are judged clear', async () => {
    const { go } = await renderLayer('/dashboard')
    expect(document.querySelector('.xm-sky')).not.toBeNull()
    await go('/draw')
    expect(document.querySelector('.xm-sky')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Stop the snow' })).toBeNull()
  })

  test('is not drawn once the decorations are over', async () => {
    await renderLayer('/', { decor: false, gift: true })
    expect(document.querySelector('.xm-sky')).toBeNull()
  })

  test('the snow can be stopped, and stays stopped', async () => {
    await renderLayer('/')
    await userEvent.click(screen.getByRole('button', { name: 'Stop the snow' }))
    expect(document.querySelector('.xm-sky')).toBeNull()
    expect(window.localStorage.getItem(SNOW_KEY)).toBe('off')

    await userEvent.click(screen.getByRole('button', { name: 'Let it snow' }))
    expect(document.querySelectorAll('.xm-drift')).toHaveLength(3)
    // twelve flakes a depth, each with its twin one screen up
    expect(document.querySelectorAll('.xm-snow')).toHaveLength(72)
    expect(window.localStorage.getItem(SNOW_KEY)).toBeNull()
  })

  test('a visitor who stopped the snow finds it stopped', async () => {
    expect(snowWanted()).toBe(true)
    window.localStorage.setItem(SNOW_KEY, 'off')
    expect(snowWanted()).toBe(false)

    useXmasStore.setState({ snowing: false })
    await renderLayer('/')
    expect(document.querySelector('.xm-sky')).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Let it snow' })
    ).toBeInTheDocument()
  })

  test("in the console the switch is the sidebar's, not a corner button", async () => {
    await renderLayer('/keys')
    expect(document.querySelectorAll('.xm-snow')).toHaveLength(72)
    expect(screen.queryByRole('button', { name: 'Stop the snow' })).toBeNull()
  })
})

describe('the hat', () => {
  test('is for the bear logo, not for a logo of the operator’s own', () => {
    expect(wearsHat('/brand/logo.png')).toBe(true)
    expect(wearsHat('https://api.little-bear.app/brand/logo.png?v=2')).toBe(
      true
    )
    expect(wearsHat('/logo.svg')).toBe(false)
    expect(wearsHat('https://example.com/my-logo.png')).toBe(false)
  })

  test('is decoration: hidden from assistive technology', () => {
    const { container } = render(<SantaHat />)
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true'
    )
  })
})

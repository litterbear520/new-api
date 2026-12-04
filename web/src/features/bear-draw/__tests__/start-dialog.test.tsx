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
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useSearch,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { HomeFeed } from '../components/home/home-feed'
import { GALLERY } from '../data/gallery'

/*
 * An idea's 开始制作 window on the home page (H-13, H-23 to H-26): it is
 * open while the address names the idea, so a shared link opens it;
 * 上一个 and 下一个 go through the category shown and hide at its ends.
 */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))
vi.mock('@/features/draw/hooks/use-image-url', () => ({
  useImageUrl: () => undefined,
}))

function Feed() {
  const { idea } = useSearch({ strict: false }) as { idea?: string }
  return <HomeFeed idea={idea} onOpenSkill={vi.fn()} onTrySkill={vi.fn()} />
}

function openAt(url: string) {
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: Feed,
    validateSearch: (s: Record<string, unknown>) => ({
      idea: typeof s.idea === 'string' ? s.idea : undefined,
      p: typeof s.p === 'string' ? s.p : undefined,
    }),
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  render(<RouterProvider router={router} />)
  return router
}

const realScrollTo = Element.prototype.scrollTo
beforeEach(() => {
  Element.prototype.scrollTo = vi.fn()
  sessionStorage.clear()
  useBearDrawStore.setState({ uid: 1, ideaFavorites: [] })
})
afterEach(() => {
  Element.prototype.scrollTo = realScrollTo
})

const windowOf = (title: string) =>
  screen.findByRole('dialog', { name: title }, { timeout: 8000 })

describe('an idea’s window', () => {
  test('a link to it opens the home on 创意 with its window open', async () => {
    const second = GALLERY[1]
    // left on another tab: the link still shows the ideas
    openAt(`/draw?idea=${second.id}`)
    const win = await windowOf(second.title)
    // the page behind the window is hidden from screen readers meanwhile
    expect(
      screen.getByRole('tab', { name: 'Ideas', hidden: true })
    ).toHaveAttribute('aria-selected', 'true')
    expect(
      within(win).getByRole('button', { name: 'Previous idea' })
    ).toBeInTheDocument()
  })

  test('上一个 and 下一个 follow the category shown and hide at its ends (keeping their place)', async () => {
    const user = userEvent.setup()
    const cat = GALLERY[0].category
    const inCat = GALLERY.filter((it) => it.category === cat)
    const router = openAt('/draw')
    await user.click(await screen.findByRole('tab', { name: cat }))
    await user.click(
      await screen.findByRole('button', {
        name: `Open the idea “${inCat[0].title}”`,
      })
    )
    let win = await windowOf(inCat[0].title)
    expect(within(win).queryByRole('button', { name: 'Previous idea' })).toBe(
      null
    )
    // still there to keep × in place, but not seen, pressed or read (a
    // hidden button has no name to find it by)
    const gone = win.querySelector('[aria-label="Previous idea"]')
    expect(gone).toBeDisabled()
    expect(gone).not.toBeVisible()
    if (inCat.length > 1) {
      await user.click(within(win).getByRole('button', { name: 'Next idea' }))
      win = await windowOf(inCat[1].title)
      expect(router.state.location.search).toEqual({ idea: inCat[1].id })
      await user.click(
        within(win).getByRole('button', { name: 'Previous idea' })
      )
      win = await windowOf(inCat[0].title)
    }

    // the last of all the ideas has no 下一个
    const last = GALLERY.at(-1)
    if (!last) throw new Error('no ideas')
    await router.navigate({ to: '/draw', search: { idea: last.id } })
    win = await windowOf(last.title)
    expect(within(win).queryByRole('button', { name: 'Next idea' })).toBe(null)
  })

  test('its photo missing: 开始制作 cannot be pressed and says what it waits for', async () => {
    const idea = GALLERY.find((it) => it.needsPhoto)
    if (!idea) throw new Error('no idea that needs a photo')
    openAt(`/draw?idea=${idea.id}`)
    const win = await windowOf(idea.title)
    const go = within(win).getByRole('button', { name: 'Start making' })
    expect(go).toBeDisabled()
    expect(go).toHaveAccessibleDescription(/^Still needed: /)
    expect(within(win).getByText(/^Still needed: /)).toBeVisible()
  })

  test('an idea that is not there: the address drops it', async () => {
    const router = openAt('/draw?idea=no-such-idea')
    await waitFor(() => expect(router.state.location.search).toEqual({}), {
      timeout: 8000,
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('分享 copies the link that opens this window', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const idea = GALLERY[3]
    openAt(`/draw?idea=${idea.id}`)
    const win = await windowOf(idea.title)
    await user.click(within(win).getByRole('button', { name: 'Copy link' }))
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/draw?idea=${idea.id}`
    )
  })

  test('saved, it is in 收藏; closing gives the focus back to its card', async () => {
    const user = userEvent.setup()
    const idea = GALLERY[0]
    const router = openAt('/draw')
    const card = await screen.findByRole(
      'button',
      { name: `Open the idea “${idea.title}”` },
      { timeout: 8000 }
    )
    expect(screen.queryByRole('tab', { name: 'Favourites' })).toBeNull()
    await user.click(card)
    const win = await windowOf(idea.title)
    const save = within(win).getByRole('button', { name: 'Save this idea' })
    await user.click(save)
    expect(save).toHaveAttribute('aria-pressed', 'true')
    expect(useBearDrawStore.getState().ideaFavorites).toEqual([idea.id])

    await user.keyboard('{Escape}')
    await waitFor(() => expect(router.state.location.search).toEqual({}))
    await waitFor(() => expect(card).toHaveFocus())

    await user.click(screen.getByRole('tab', { name: 'Favourites' }))
    const panel = screen.getByRole('tabpanel', { name: 'Favourites' })
    expect(
      within(panel)
        .getAllByRole('figure')
        .map((f) => within(f).getByText(idea.title).textContent)
    ).toEqual([idea.title])
  })

  test('opened from the page, closing goes back to where it was: one step back leaves the home', async () => {
    const user = userEvent.setup()
    const idea = GALLERY[0]
    const router = openAt('/draw?p=proj')
    // from the project to the home page
    await router.navigate({ to: '/draw', search: {} })
    await user.click(
      await screen.findByRole(
        'button',
        { name: `Open the idea “${idea.title}”` },
        { timeout: 8000 }
      )
    )
    await windowOf(idea.title)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(router.state.location.search).toEqual({}))

    router.history.back()
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ p: 'proj' })
    )
  })

  test('opened from a shared link, closing leaves the home page in its place', async () => {
    const user = userEvent.setup()
    const idea = GALLERY[2]
    const router = openAt(`/draw?idea=${idea.id}`)
    await windowOf(idea.title)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(router.state.location.search).toEqual({}))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

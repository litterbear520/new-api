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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { adjustItem, moveItems, sendToBack } from '../lib/scene/ops'
import type { Item, Scene } from '../types'
import { pointer, scene, shapeItem } from './canvas-fixture'
import {
  closePages,
  key,
  openPage,
  project,
  saved,
} from './canvas-page.fixture'

/*
 * 最近的项目 sort by the last edit of what is on the canvas: adding,
 * pasting, copying, typing, changing a property or deleting puts the
 * project first. Moving, resizing, restacking and the view do not.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: () => null,
  loadImageUrl: async () => null,
}))

let now = 100
beforeEach(() => {
  now = 100
  vi.spyOn(Date, 'now').mockImplementation(() => ++now)
})
afterEach(() => {
  closePages()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** p1 on the canvas, p2 edited after it. */
function twoProjects(more: Item[] = []) {
  const page = openPage([
    project('p1', scene([...more, shapeItem('s', { x: 2000, y: 2000 })])),
    { ...project('p2', scene([])), updatedAt: 50 },
  ])
  const order = () => useBearDrawStore.getState().projects.map((p) => p.id)
  expect(order()).toEqual(['p2', 'p1'])
  return { ...page, order }
}

describe('what puts a project first among the recent ones', () => {
  test('a text added on its canvas', async () => {
    const { cv, order } = twoProjects()
    cv.setTool('text')
    pointer(cv.el, 'pointerdown', 100, 100)
    pointer(cv.el, 'pointerup', 100, 100)
    await new Promise((r) => setTimeout(r, 0))
    const el = cv.el.querySelector<HTMLElement>('[contenteditable]')
    if (!el) throw new Error('not typing')
    el.textContent = '新品上市'
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(saved().map((it) => it.kind)).toEqual(['shape', 'text'])
    expect(order()).toEqual(['p1', 'p2'])
  })

  test('a rectangle added', () => {
    const { cv, order } = twoProjects()
    cv.setTool('rect')
    pointer(cv.el, 'pointerdown', 100, 100)
    pointer(cv.el, 'pointerup', 100, 100)
    expect(saved()).toHaveLength(2)
    expect(order()).toEqual(['p1', 'p2'])
  })

  test('a property changed', () => {
    const { commit, order } = twoProjects()
    commit((s) => adjustItem(s, 's', { color: '#ff0000' }), ['s'])
    expect(order()).toEqual(['p1', 'p2'])
  })

  test('a deletion', () => {
    const { cv, order } = twoProjects()
    cv.select(['s'])
    cv.el.focus()
    key('Delete')
    expect(saved()).toHaveLength(0)
    expect(order()).toEqual(['p1', 'p2'])
  })
})

describe('what leaves the order as it is', () => {
  test.each([
    ['a move', (x: Scene) => moveItems(x, ['s'], 40, 0)],
    ['a resize', (x: Scene) => adjustItem(x, 's', { w: 300, h: 200 })],
    ['a restack', (x: Scene) => sendToBack(x, ['s'])],
  ])('%s', (_name, edit) => {
    const { commit, order } = twoProjects([shapeItem('under')])
    const before = saved()
    commit(edit, ['s'])
    expect(saved()).not.toBe(before)
    expect(order()).toEqual(['p2', 'p1'])
  })
})

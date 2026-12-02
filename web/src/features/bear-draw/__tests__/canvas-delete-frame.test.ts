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
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { setFrameLayout } from '../lib/scene/ops'
import type { Item, Scene } from '../types'
import {
  cleanUp,
  frameItem,
  groupItem,
  picture,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import {
  closePages,
  key,
  menuOf,
  openPage,
  pick,
  project,
  saved,
} from './canvas-page.fixture'

/*
 * Deleting (C-31, C-40): Delete skips locked objects; a group goes with
 * what it holds. A frame drawn by hand goes alone (删除画框) and its
 * objects stay; 删除画框及内容 takes them too. A set the drawing made still
 * goes whole on Delete, with 撤销 in a toast.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
}))

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  closePages()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

const ids = (items: readonly Item[]) => items.map((it) => it.id)
const frameEl = (cv: { el: HTMLElement }, id: string) =>
  cv.el.querySelector(`[data-cv-title="${id}"]`) ?? cv.el

/** A frame drawn with the frame tool, holding a shape. */
const drawn = () => [
  frameItem('f', {
    origin: 'user',
    layoutMode: undefined,
    color: '#fff',
    w: 1024,
    h: 1024,
  }),
  shapeItem('s', { frameId: 'f', x: 100, y: 100 }),
]

describe('on the canvas', () => {
  test('Delete skips locked objects; a group goes with what it holds', () => {
    const v = showScene(
      scene([
        shapeItem('locked', { locked: true }),
        groupItem('g'),
        shapeItem('m1', { frameId: 'g', x: 400 }),
        textItem('m2', { frameId: 'g', x: 800 }),
        shapeItem('keep', { x: 2000 }),
      ])
    )
    v.cv.select(['locked', 'g'])
    v.cv.el.focus()
    key('Delete')
    expect(ids(v.scene().items)).toEqual(['locked', 'keep'])
  })

  test('Delete on a hand-drawn frame takes the frame alone; what it held stays where it is', () => {
    const v = showScene(scene(drawn()))
    v.cv.select(['f'])
    v.cv.el.focus()
    key('Backspace')
    expect(ids(v.scene().items)).toEqual(['s'])
    expect(v.scene().items[0]).toMatchObject({ x: 100, y: 100 })
    expect(v.scene().items[0]).not.toHaveProperty('frameId')
  })

  test('删除画框及内容 takes everything in it', () => {
    const v = showScene(scene(drawn()))
    v.cv.select(['f'])
    expect(menuOf(v.cv, frameEl(v.cv, 'f'))).toEqual(
      expect.arrayContaining(['Delete frame', 'Delete frame and contents'])
    )
    pick(v.cv, 'Delete frame and contents')
    expect(v.scene().items).toEqual([])
  })
})

describe('what Delete takes follows who made the frame, not its layout', () => {
  const layout = (s: Scene, mode: 'auto' | 'manual') =>
    setFrameLayout(s, 'f', mode)
  const set = () =>
    scene([
      frameItem('f', { origin: 'set' }),
      picture('a', { frameId: 'f' }),
      picture('b', { frameId: 'f' }),
    ])

  test.each([
    ['auto', ['auto']],
    ['auto, then back to manual', ['auto', 'manual']],
  ] as const)(
    'a hand-drawn frame switched to %s still goes alone, and its menu says so',
    (_name, modes) => {
      const v = showScene(scene(drawn()))
      for (const mode of modes) v.set(layout(v.scene(), mode))
      v.cv.select(['f'])
      expect(menuOf(v.cv, frameEl(v.cv, 'f'))).toEqual(
        expect.arrayContaining(['Delete frame', 'Delete frame and contents'])
      )
      key('Escape')
      v.cv.select(['f'])
      v.cv.el.focus()
      key('Delete')
      expect(ids(v.scene().items)).toEqual(['s'])
    }
  )

  test.each([
    ['manual', ['manual']],
    ['manual, then back to auto', ['manual', 'auto']],
  ] as const)(
    'a set switched to %s still goes with its pictures, and its menu says so',
    (_name, modes) => {
      const v = showScene(set())
      for (const mode of modes) v.set(layout(v.scene(), mode))
      v.cv.select(['f'])
      expect(menuOf(v.cv, frameEl(v.cv, 'f'))).toEqual(
        expect.arrayContaining(['Delete frame', 'Delete this set'])
      )
      key('Escape')
      v.cv.select(['f'])
      v.cv.el.focus()
      key('Delete')
      expect(v.scene().items).toEqual([])
    }
  )
})

describe('on the project page', () => {
  // The drawn frame below the set.
  const lower = (it: Item): Item => ({ ...it, y: it.y + 3000 })
  const set = () =>
    project(
      'p1',
      scene([
        frameItem('set'),
        picture('a', { frameId: 'set' }),
        picture('b', { frameId: 'set' }),
        ...drawn().map(lower),
      ])
    )

  test('Delete on a set the drawing made takes it whole, with 撤销 in a toast', () => {
    const { cv } = openPage([set()])
    cv.select(['set'])
    cv.el.focus()
    key('Delete')
    expect(ids(saved())).toEqual(['f', 's'])
    expect(vi.mocked(toast)).toHaveBeenCalledWith(
      'Set deleted',
      expect.anything()
    )
    const opts = vi.mocked(toast).mock.calls[0]?.[1] as unknown as {
      action: { onClick: () => void }
    }
    opts.action.onClick()
    expect(ids(saved()).sort()).toEqual(['a', 'b', 'f', 's', 'set'])
  })

  test('删除画框 on a set leaves its pictures on the canvas, without a toast', () => {
    const { cv } = openPage([set()])
    cv.select(['set'])
    expect(menuOf(cv, frameEl(cv, 'set'))).toEqual(
      expect.arrayContaining(['Delete frame', 'Delete this set'])
    )
    pick(cv, 'Delete frame')
    expect(ids(saved()).sort()).toEqual(['a', 'b', 'f', 's'])
    expect(vi.mocked(toast)).not.toHaveBeenCalled()
  })

  test('Delete on a hand-drawn frame takes it alone', () => {
    const { cv } = openPage([set()])
    cv.select(['f'])
    cv.el.focus()
    key('Delete')
    expect(ids(saved()).sort()).toEqual(['a', 'b', 's', 'set'])
  })
})

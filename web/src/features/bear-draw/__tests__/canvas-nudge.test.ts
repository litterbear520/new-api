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

import type { Item } from '../types'
import {
  cleanUp,
  frameItem,
  lineItem,
  picture,
  scene,
  selected,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import {
  closePages,
  key,
  openPage,
  project,
  saved,
  undo,
} from './canvas-page.fixture'

/*
 * The arrow keys move what is selected, 1 px or 10 with Shift, and a run
 * of them is one step of 撤销 (C-17); with nothing selected they pan as
 * before. Tab goes from object to object, selecting each (C-14).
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
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const find = (items: readonly Item[], id: string) =>
  items.find((it) => it.id === id)

describe('the arrow keys', () => {
  test('move the selection 1 px, 10 with Shift', () => {
    const v = showScene(scene([shapeItem('s'), textItem('t', { x: 600 })]))
    v.cv.select(['s', 't'])
    v.cv.el.focus()
    expect(key('ArrowRight').defaultPrevented).toBe(true)
    key('ArrowDown', { shiftKey: true })
    key('ArrowLeft')
    key('ArrowLeft')
    key('ArrowUp')
    expect(find(v.scene().items, 's')).toMatchObject({ x: -1, y: 9 })
    expect(find(v.scene().items, 't')).toMatchObject({ x: 599, y: 9 })
    // The view stayed.
    expect(v.cv.getCamera()).toEqual({ x: 0, y: 0, s: 1 })
  })

  test('with nothing selected they pan the view, as before', () => {
    const v = showScene(scene([shapeItem('s')]))
    v.cv.el.focus()
    key('ArrowRight')
    expect(v.cv.getCamera().x).toBeLessThan(0)
    expect(v.edits).toHaveLength(0)
  })

  test('a locked object and a picture in a set do not move; the view stays', () => {
    const v = showScene(
      scene([
        shapeItem('locked', { locked: true }),
        frameItem('set', { x: 2000 }),
        picture('a', { frameId: 'set' }),
      ])
    )
    for (const id of ['locked', 'a']) {
      v.cv.select([id])
      v.cv.el.focus()
      const was = find(v.scene().items, id)
      key('ArrowRight', { shiftKey: true })
      expect(find(v.scene().items, id), id).toEqual(was)
    }
    expect(v.cv.getCamera()).toEqual({ x: 0, y: 0, s: 1 })
  })

  test('a run of presses is one step of 撤销; a pause starts another', () => {
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const { cv } = openPage([project('p1', scene([shapeItem('s')]))])
    cv.select(['s'])
    cv.el.focus()
    for (let k = 0; k < 3; k++) {
      key('ArrowRight')
      now += 200
    }
    now += 800
    key('ArrowDown')
    expect(find(saved(), 's')).toMatchObject({ x: 3, y: 1 })
    undo()
    expect(find(saved(), 's')).toMatchObject({ x: 3, y: 0 })
    undo()
    expect(find(saved(), 's')).toMatchObject({ x: 0, y: 0 })
  })
})

describe('a press that moves nothing', () => {
  test('is no step of 撤销: the next 撤销 takes back the move before it', () => {
    const { cv } = openPage([
      project(
        'p1',
        scene([
          frameItem('set'),
          picture('a', { frameId: 'set' }),
          picture('b', { frameId: 'set' }),
          shapeItem('s', { x: 5000 }),
        ])
      ),
    ])
    cv.el.focus()
    cv.select(['s'])
    key('ArrowRight')
    expect(find(saved(), 's')?.x).toBe(5001)
    const a = find(saved(), 'a')
    cv.select(['a'])
    key('ArrowRight')
    // The set put its picture back.
    expect(find(saved(), 'a')).toEqual(a)
    undo()
    expect(find(saved(), 's')?.x).toBe(5000)
  })
})

describe('Tab', () => {
  const start = () =>
    showScene(
      scene([
        shapeItem('a'),
        textItem('b', { x: 400 }),
        lineItem('c', { x: 800 }),
      ])
    )

  test('goes from object to object in stacking order, Shift+Tab back', () => {
    const v = start()
    v.cv.el.focus()
    expect(key('Tab').defaultPrevented).toBe(true)
    expect(selected(v.cv)).toEqual(['a'])
    key('Tab')
    expect(selected(v.cv)).toEqual(['b'])
    key('Tab', { shiftKey: true })
    expect(selected(v.cv)).toEqual(['a'])
    // The keyboard stays on the canvas meanwhile.
    expect(document.activeElement).toBe(v.cv.el)
  })

  test('past the last object the keyboard moves on', () => {
    const v = start()
    v.cv.select(['c'])
    v.cv.el.focus()
    expect(key('Tab').defaultPrevented).toBe(false)
    expect(selected(v.cv)).toEqual(['c'])
  })

  test('brings an object off screen into view, at the same zoom', () => {
    // Reduced motion: the camera goes there at once.
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const v = showScene(scene([shapeItem('a'), shapeItem('far', { x: 5000 })]))
    v.cv.select(['a'])
    v.cv.el.focus()
    key('Tab')
    expect(selected(v.cv)).toEqual(['far'])
    // Its centre (5110, 72.5) in the middle of the 1000 × 600 view.
    expect(v.cv.getCamera()).toEqual({ x: 500 - 5110, y: 300 - 72.5, s: 1 })
  })

  test('leaves the tool bar and menus their own keys', () => {
    const v = start()
    const tool = v.cv.el.querySelector<HTMLButtonElement>('[data-tool="hand"]')
    tool?.focus()
    expect(key('Tab').defaultPrevented).toBe(false)
    expect(selected(v.cv)).toEqual([])
  })
})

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

import type { CanvasApi } from '../lib/canvas/types'
import { rotateVector } from '../lib/scene/rotation'
import type { Item } from '../types'
import {
  cleanUp,
  drag,
  frameItem,
  groupItem,
  lineItem,
  nextFrame,
  picture,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'

/*
 * Resizing (inventory C-18, C-19): texts, shapes, lines and frames drawn
 * by hand from their bottom-right handle, without keeping their ratio and
 * along their own sides when turned; a group scales what it holds; a set
 * the drawing made sizes itself; pictures keep their four corners.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

const handle = (cv: CanvasApi, corner: string) =>
  cv.el.querySelector<HTMLElement>(`[data-cv-handle="${corner}"]`)

/** The corners whose handles show. */
async function corners(cv: CanvasApi): Promise<string[]> {
  await nextFrame()
  return ['nw', 'ne', 'sw', 'se'].filter(
    (k) => handle(cv, k)?.style.display !== 'none'
  )
}

const find = (items: readonly Item[], id: string) =>
  items.find((it) => it.id === id)

describe('the resize handle', () => {
  test('a text, a shape, a line and a hand-drawn frame have the bottom-right one', async () => {
    const v = showScene(
      scene([
        textItem('t'),
        shapeItem('s', { x: 400 }),
        lineItem('l', { x: 800 }),
        frameItem('f', {
          y: 1000,
          origin: 'user',
          layoutMode: undefined,
          color: '#fff',
        }),
      ])
    )
    for (const id of ['t', 's', 'l', 'f']) {
      v.cv.select([id])
      expect(await corners(v.cv), id).toEqual(['se'])
    }
  })

  test('a picture keeps its four corners; a set the drawing made has none', async () => {
    const v = showScene(
      scene([
        frameItem('set'),
        picture('a', { frameId: 'set' }),
        picture('free', { x: 3000 }),
      ])
    )
    v.cv.select(['free'])
    expect(await corners(v.cv)).toEqual(['nw', 'ne', 'sw', 'se'])
    v.cv.select(['set'])
    expect(await corners(v.cv)).toEqual([])
  })

  test('none while several objects are selected', async () => {
    const v = showScene(scene([shapeItem('s'), shapeItem('r', { x: 400 })]))
    v.cv.select(['s', 'r'])
    expect(await corners(v.cv)).toEqual([])
  })
})

describe('resizing', () => {
  test('a shape follows the pointer without keeping its ratio; its top-left corner stays', () => {
    const v = showScene(scene([shapeItem('s', { x: 100, y: 100 })]))
    v.cv.select(['s'])
    const h = handle(v.cv, 'se')
    if (!h) throw new Error('no handle')
    drag(v.cv, h, [320, 245], [420, 265])
    expect(find(v.scene().items, 's')).toMatchObject({
      x: 100,
      y: 100,
      w: 320,
      h: 165,
    })
    expect(v.edits).toHaveLength(1)
  })

  test('a turned shape grows along its own sides; the corner across stays where it is drawn', () => {
    const it = shapeItem('s', { x: 0, y: 0, w: 220, h: 145, rotation: 90 })
    const v = showScene(scene([it]))
    v.cv.select(['s'])
    const h = handle(v.cv, 'se')
    if (!h) throw new Error('no handle')
    // Its own top-left corner, where it is drawn.
    const corner = (b: { x: number; y: number; w: number; h: number }) => {
      const o = rotateVector(-b.w / 2, -b.h / 2, 90)
      return { x: b.x + b.w / 2 + o.x, y: b.y + b.h / 2 + o.y }
    }
    const before = corner(it)
    // Straight down on screen is along its width once turned a quarter.
    drag(v.cv, h, [0, 0], [0, 100])
    const now = find(v.scene().items, 's')
    if (!now) throw new Error('gone')
    expect(now).toMatchObject({ w: 320, h: 145, rotation: 90 })
    const after = corner(now)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  test('a text and a hand-drawn frame resize the same way', () => {
    const v = showScene(
      scene([
        textItem('t'),
        frameItem('f', {
          y: 1000,
          origin: 'user',
          layoutMode: undefined,
          color: '#fff',
        }),
      ])
    )
    for (const [id, x, y] of [
      ['t', 260, 82],
      ['f', 640, 1360],
    ] as const) {
      v.cv.select([id])
      const h = handle(v.cv, 'se')
      if (!h) throw new Error('no handle')
      const was = find(v.scene().items, id)
      drag(v.cv, h, [x, y], [x + 40, y - 20])
      expect(find(v.scene().items, id), id).toMatchObject({
        w: (was?.w ?? 0) + 40,
        h: (was?.h ?? 0) - 20,
      })
    }
  })

  test('a group scales what it holds by the same amount (C-19)', () => {
    const v = showScene(
      scene([
        groupItem('g'),
        shapeItem('m1', { frameId: 'g', w: 100, h: 100 }),
        shapeItem('m2', { frameId: 'g', x: 200, w: 100, h: 100 }),
      ])
    )
    v.cv.select(['g'])
    const h = handle(v.cv, 'se')
    if (!h) throw new Error('no handle')
    drag(v.cv, h, [300, 100], [600, 200])
    const items = v.scene().items
    expect(find(items, 'g')).toMatchObject({ x: 0, y: 0, w: 600, h: 200 })
    expect(find(items, 'm1')).toMatchObject({ x: 0, y: 0, w: 200, h: 200 })
    expect(find(items, 'm2')).toMatchObject({ x: 400, y: 0, w: 200, h: 200 })
  })

  test('a picture still keeps its ratio from a corner', () => {
    const v = showScene(scene([picture('p', { w: 800, h: 400 })]))
    v.cv.select(['p'])
    const h = handle(v.cv, 'se')
    if (!h) throw new Error('no handle')
    drag(v.cv, h, [800, 400], [400, 150])
    expect(find(v.scene().items, 'p')).toMatchObject({ w: 400, h: 200 })
  })

  test('a turned picture keeps its ratio along its own sides, the corner across staying', () => {
    const it = picture('p', { w: 800, h: 400, rotation: 90 })
    const v = showScene(scene([it]))
    v.cv.select(['p'])
    const h = handle(v.cv, 'se')
    if (!h) throw new Error('no handle')
    const corner = (b: { x: number; y: number; w: number; h: number }) => {
      const o = rotateVector(-b.w / 2, -b.h / 2, 90)
      return { x: b.x + b.w / 2 + o.x, y: b.y + b.h / 2 + o.y }
    }
    const before = corner(it)
    // Turned a quarter, its width runs down the screen: 400 down → 400 wide.
    drag(v.cv, h, [600, 600], [before.x - 200, before.y + 400])
    const now = find(v.scene().items, 'p')
    if (!now) throw new Error('gone')
    expect(now).toMatchObject({ w: 400, h: 200 })
    const after = corner(now)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })
})

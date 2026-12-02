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

import { image } from '../lib/canvas-model'
import type { CanvasApi } from '../lib/canvas/types'
import type { Item } from '../types'
import {
  cleanUp,
  drag,
  drawnBox,
  elOf,
  frameItem,
  groupItem,
  lineItem,
  nextFrame,
  picture,
  pointer,
  scene,
  selected,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'

/*
 * Selecting and moving every kind of object (inventory C-10 to C-16, C-29,
 * C-30): click, Shift, a marquee that takes only what it wholly holds,
 * groups selected before their members, Esc; dragging moves what is
 * selected with what it holds, locked objects stay, objects join and
 * leave frames. The screen = world here (camera at 0, 0, 100%).
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

function click(
  cv: CanvasApi,
  target: Element,
  x: number,
  y: number,
  shift = false
) {
  pointer(target, 'pointerdown', x, y, { shiftKey: shift })
  pointer(cv.el, 'pointerup', x, y, { shiftKey: shift })
}

function el(cv: CanvasApi, id: string): HTMLElement {
  const e = elOf(cv, id)
  if (!e) throw new Error(`${id} not shown`)
  return e
}

const find = (items: readonly Item[], id: string) =>
  items.find((it) => it.id === id)

function press(key: string, opts: KeyboardEventInit = {}) {
  ;(document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...opts,
    })
  )
}

/** A text, a rectangle and a line side by side. */
const three = () =>
  scene([
    textItem('t', { x: 0, y: 0 }),
    shapeItem('s', { x: 400, y: 0 }),
    lineItem('l', { x: 800, y: 0 }),
  ])

describe('selecting', () => {
  test('a click selects a text, a shape or a line; a click on the empty canvas lets go', async () => {
    const v = showScene(three())
    for (const [id, x] of [
      ['t', 10],
      ['s', 410],
      ['l', 810],
    ] as const) {
      click(v.cv, el(v.cv, id), x, 2)
      expect(selected(v.cv), id).toEqual([id])
      expect(el(v.cv, id).classList.contains('is-sel')).toBe(true)
    }
    click(v.cv, v.cv.el, 2000, 2000)
    expect(selected(v.cv)).toEqual([])
    expect(v.edits).toHaveLength(0)
  })

  test('several selected are counted as pictures only when all are pictures', async () => {
    const v = showScene(
      scene([
        picture('a', { x: 0, y: 0 }),
        picture('b', { x: 900, y: 0 }),
        shapeItem('s', { x: 2000, y: 0 }),
      ]),
      { camera: { x: 0, y: 0, s: 0.2 } }
    )
    const label = () =>
      v.cv.el.querySelector<HTMLElement>('.bd-cv-size')?.textContent
    v.cv.select(['a', 'b'])
    await nextFrame()
    expect(label()).toBe('2 pictures selected')
    v.cv.select(['a', 's'])
    await nextFrame()
    expect(label()).toBe('2 objects selected')
    v.cv.select(['a', 'b', 's'])
    await nextFrame()
    expect(label()).toBe('3 objects selected')
  })

  test('Shift adds an object to the selection and takes it away again', () => {
    const v = showScene(
      scene([...three().items, picture('p', { x: 1200, y: 0 })])
    )
    click(v.cv, el(v.cv, 't'), 10, 10)
    click(v.cv, el(v.cv, 's'), 410, 10, true)
    click(v.cv, el(v.cv, 'p'), 1210, 10, true)
    expect(selected(v.cv)).toEqual(['p', 's', 't'])
    click(v.cv, el(v.cv, 's'), 410, 10, true)
    expect(selected(v.cv)).toEqual(['p', 't'])
  })

  test('a marquee takes only what it wholly holds', () => {
    const v = showScene(three())
    // Around the text and half of the rectangle.
    drag(v.cv, v.cv.el, [-10, -10], [500, 300])
    expect(selected(v.cv)).toEqual(['t'])
    // Shift adds what the next one holds.
    pointer(v.cv.el, 'pointerdown', 390, -10, { shiftKey: true })
    pointer(v.cv.el, 'pointermove', 700, 200, { shiftKey: true })
    pointer(v.cv.el, 'pointermove', 1100, 300, { shiftKey: true })
    pointer(v.cv.el, 'pointerup', 1100, 300, { shiftKey: true })
    expect(selected(v.cv)).toEqual(['l', 's', 't'])
  })

  test('a marquee goes by the upright box around a turned object', () => {
    // 200 × 200 turned 45°: the box around it is about 283 wide, from 59 to 341.
    const v = showScene(
      scene([shapeItem('d', { x: 100, y: 100, w: 200, h: 200, rotation: 45 })])
    )
    drag(v.cv, v.cv.el, [90, 90], [310, 310])
    expect(selected(v.cv)).toEqual([])
    drag(v.cv, v.cv.el, [50, 50], [350, 350])
    expect(selected(v.cv)).toEqual(['d'])
  })

  test('a marquee around a whole frame takes the frame, not what it holds', () => {
    const v = showScene(
      scene([
        frameItem('f', {
          origin: 'user',
          layoutMode: undefined,
          x: 0,
          y: 0,
          w: 600,
          h: 600,
        }),
        shapeItem('in', { frameId: 'f', x: 100, y: 100 }),
        textItem('out', { x: 700, y: 100 }),
      ])
    )
    drag(v.cv, v.cv.el, [-20, -20], [1000, 700])
    expect(selected(v.cv)).toEqual(['f', 'out'])
    // Inside the frame only: what it holds.
    drag(v.cv, v.cv.el, [50, 50], [400, 400])
    expect(selected(v.cv)).toEqual(['in'])
  })

  test('a click on a group member selects the group; a click on it then selects the member', () => {
    const v = showScene(
      scene([
        groupItem('g'),
        shapeItem('a', { frameId: 'g', x: 0, y: 0 }),
        shapeItem('b', { frameId: 'g', x: 400, y: 0 }),
      ])
    )
    click(v.cv, el(v.cv, 'a'), 10, 10)
    expect(selected(v.cv)).toEqual(['g'])
    click(v.cv, el(v.cv, 'a'), 10, 10)
    expect(selected(v.cv)).toEqual(['a'])
    // Another member while one is selected: the group again.
    click(v.cv, el(v.cv, 'b'), 410, 10)
    expect(selected(v.cv)).toEqual(['g'])
    // A marquee over a member takes its group.
    click(v.cv, v.cv.el, 2000, 2000)
    drag(v.cv, v.cv.el, [-10, -10], [300, 200])
    expect(selected(v.cv)).toEqual(['g'])
  })

  test('Esc lets go of the selection, and first puts a tool away', () => {
    const v = showScene(three())
    click(v.cv, el(v.cv, 't'), 10, 10)
    v.cv.el.focus()
    v.cv.setTool('rect')
    press('Escape')
    expect(v.cv.getTool()).toBe('select')
    expect(selected(v.cv)).toEqual(['t'])
    press('Escape')
    expect(selected(v.cv)).toEqual([])
  })
})

describe('moving', () => {
  test('a dragged text moves with the pointer as one edit on release; nothing is written before', async () => {
    const v = showScene(three())
    drag(v.cv, el(v.cv, 't'), [20, 20], [75, 55], false)
    await nextFrame()
    expect(v.edits).toHaveLength(0)
    expect(drawnBox(v.cv, 't')).toMatchObject({ x: 55, y: 35 })
    pointer(v.cv.el, 'pointerup', 75, 55)
    expect(v.edits).toHaveLength(1)
    expect(find(v.scene().items, 't')).toMatchObject({ x: 55, y: 35 })
    // Where it was drawn just before release.
    expect(drawnBox(v.cv, 't')).toMatchObject({ x: 55, y: 35 })
    expect(selected(v.cv)).toEqual(['t'])
  })

  test('several selected objects of any kind move together', () => {
    const v = showScene(
      scene([...three().items, picture('p', { x: 1200, y: 0 })])
    )
    v.cv.select(['t', 'l', 'p'])
    drag(v.cv, el(v.cv, 'l'), [810, 2], [910, 102])
    const s = v.scene().items
    expect(find(s, 't')).toMatchObject({ x: 100, y: 100 })
    expect(find(s, 'l')).toMatchObject({ x: 900, y: 100 })
    expect(find(s, 'p')).toMatchObject({ x: 1300, y: 100 })
    expect(find(s, 's')).toMatchObject({ x: 400, y: 0 })
  })

  test('a click (no move) on one of several selected selects only it', () => {
    const v = showScene(three())
    v.cv.select(['t', 's'])
    click(v.cv, el(v.cv, 's'), 410, 10)
    expect(selected(v.cv)).toEqual(['s'])
    expect(v.edits).toHaveLength(0)
  })

  test('a group moves with its members; a member selected moves alone and the group fits it', () => {
    const v = showScene(
      scene([
        groupItem('g'),
        shapeItem('a', { frameId: 'g', x: 0, y: 0 }),
        shapeItem('b', { frameId: 'g', x: 1600, y: 180 }),
      ])
    )
    drag(v.cv, el(v.cv, 'a'), [10, 10], [22, 30])
    let s = v.scene().items
    expect(find(s, 'a')).toMatchObject({ x: 12, y: 20 })
    expect(find(s, 'b')).toMatchObject({ x: 1612, y: 200 })
    expect(find(s, 'g')).toMatchObject({ x: 12, y: 20 })
    // Now the member alone.
    click(v.cv, el(v.cv, 'a'), 20, 30)
    expect(selected(v.cv)).toEqual(['a'])
    drag(v.cv, el(v.cv, 'a'), [20, 30], [20, 130])
    s = v.scene().items
    expect(find(s, 'a')).toMatchObject({ x: 12, y: 120 })
    expect(find(s, 'b')).toMatchObject({ x: 1612, y: 200 })
    expect(find(s, 'a')?.frameId).toBe('g')
    expect(find(s, 'g')).toMatchObject({ x: 12, y: 120 })
  })

  test('a frame moves with what it holds', () => {
    const v = showScene(
      scene([
        frameItem('f', {
          origin: 'user',
          layoutMode: undefined,
          x: 0,
          y: 0,
          w: 600,
          h: 600,
        }),
        shapeItem('in', { frameId: 'f', x: 100, y: 100 }),
        textItem('t', { frameId: 'f', x: 100, y: 300 }),
      ])
    )
    const title = v.cv.el.querySelector('[data-cv-title="f"]')
    if (!title) throw new Error('no title')
    drag(v.cv, title, [10, -20], [210, 80])
    const s = v.scene().items
    expect(find(s, 'f')).toMatchObject({ x: 200, y: 100 })
    expect(find(s, 'in')).toMatchObject({ x: 300, y: 200, frameId: 'f' })
    expect(find(s, 't')).toMatchObject({ x: 300, y: 400, frameId: 'f' })
  })

  test('locked objects stay while the rest of the selection moves', () => {
    const v = showScene(
      scene([shapeItem('locked', { locked: true }), textItem('t', { x: 400 })])
    )
    v.cv.select(['locked', 't'])
    drag(v.cv, el(v.cv, 't'), [410, 10], [510, 110])
    const s = v.scene().items
    expect(find(s, 'locked')).toMatchObject({ x: 0, y: 0 })
    expect(find(s, 't')).toMatchObject({ x: 500, y: 100 })
  })

  test('an object dragged wholly into a frame joins it; dragged out, it leaves', () => {
    const v = showScene(
      scene([
        frameItem('f', {
          layoutMode: undefined,
          x: 1000,
          y: 0,
          w: 800,
          h: 800,
        }),
        shapeItem('s', { x: 0, y: 0 }),
      ])
    )
    drag(v.cv, el(v.cv, 's'), [10, 10], [1110, 110])
    expect(find(v.scene().items, 's')).toMatchObject({
      x: 1100,
      y: 100,
      frameId: 'f',
    })
    // Half out: still in.
    drag(v.cv, el(v.cv, 's'), [1110, 110], [810, 110])
    expect(find(v.scene().items, 's')?.frameId).toBeUndefined()
    drag(v.cv, el(v.cv, 's'), [810, 110], [1210, 110])
    expect(find(v.scene().items, 's')?.frameId).toBe('f')
    drag(v.cv, el(v.cv, 's'), [1210, 110], [1210, 1110])
    expect(find(v.scene().items, 's')?.frameId).toBeUndefined()
  })

  test('pictures alone still drag into a set as before: the set lays them out', () => {
    const v = showScene(
      scene([
        frameItem('f'),
        picture('a', { frameId: 'f' }),
        picture('free', { x: 0, y: 3000 }),
        textItem('t', { x: 4000, y: 4000 }),
      ])
    )
    drag(v.cv, el(v.cv, 'free'), [100, 3100], [300, 300])
    const free = image(v.scene(), 'free')
    expect(free?.frameId).toBe('f')
    expect(find(v.scene().items, 't')).toMatchObject({ x: 4000, y: 4000 })
  })

  test('only looking: a press on an object selects it and a drag pans', () => {
    const v = showScene(three(), { readOnly: true })
    click(v.cv, el(v.cv, 's'), 410, 10)
    expect(selected(v.cv)).toEqual(['s'])
    drag(v.cv, el(v.cv, 's'), [410, 10], [610, 210])
    expect(v.edits).toHaveLength(0)
    expect(v.cv.getCamera()).toMatchObject({ x: 200, y: 200 })
  })
})

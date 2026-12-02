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
import type { Item, TextItem } from '../types'
import {
  cleanUp,
  elOf,
  frameItem,
  groupItem,
  lineItem,
  nextFrame,
  picture,
  pointer,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'

/*
 * Turning one object with the handle above it, about its centre, Shift in
 * 15° steps (canvas-plan.md: the replica turns pictures only from a number
 * in 「翻转与旋转」). A turned text is typed in a box over the canvas.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

const rotHandle = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('[data-cv-rotate]')

async function canTurn(cv: CanvasApi): Promise<boolean> {
  await nextFrame()
  return rotHandle(cv)?.style.display !== 'none'
}

const find = (items: readonly Item[], id: string) =>
  items.find((it) => it.id === id)

/** Presses the rotation handle, moves round the centre to `to`, lets go. */
function turn(
  cv: CanvasApi,
  from: [number, number],
  to: [number, number],
  shift = false
) {
  const h = rotHandle(cv)
  if (!h) throw new Error('no rotation handle')
  pointer(h, 'pointerdown', ...from)
  pointer(cv.el, 'pointermove', ...to, { shiftKey: shift })
  pointer(cv.el, 'pointerup', ...to, { shiftKey: shift })
}

describe('the rotation handle', () => {
  test('a text, a shape, a line and a free picture have one', async () => {
    const v = showScene(
      scene([
        textItem('t'),
        shapeItem('s', { x: 400 }),
        lineItem('l', { x: 800 }),
        picture('p', { x: 2000 }),
      ])
    )
    for (const id of ['t', 's', 'l', 'p']) {
      v.cv.select([id])
      expect(await canTurn(v.cv), id).toBe(true)
    }
  })

  test('a frame, a group, a picture in a set, a locked object and several objects have none', async () => {
    const v = showScene(
      scene([
        frameItem('set'),
        picture('a', { frameId: 'set' }),
        groupItem('g'),
        shapeItem('m', { frameId: 'g', x: 3000 }),
        shapeItem('locked', { x: 5000, locked: true }),
        shapeItem('s', { x: 6000 }),
      ])
    )
    for (const sel of [['set'], ['a'], ['g'], ['locked'], ['s', 'locked']]) {
      v.cv.select(sel)
      expect(await canTurn(v.cv), sel.join()).toBe(false)
    }
  })
})

describe('turning', () => {
  test('about the centre, by the angle the pointer went round it', () => {
    const v = showScene(scene([shapeItem('s', { w: 200, h: 100 })]))
    v.cv.select(['s'])
    // Centre (100, 50): from straight above to straight right is 90°.
    turn(v.cv, [100, -50], [250, 50])
    expect(find(v.scene().items, 's')).toMatchObject({
      x: 0,
      y: 0,
      w: 200,
      h: 100,
      rotation: 90,
    })
    expect(v.edits).toHaveLength(1)
    // Drawn turned about its centre.
    expect(elOf(v.cv, 's')?.style.transform).toContain('rotate(90deg)')
  })

  test('Shift keeps to 15° steps', () => {
    const v = showScene(scene([shapeItem('s', { w: 200, h: 100 })]))
    v.cv.select(['s'])
    // 37° clockwise from straight above.
    const a = ((-90 + 37) * Math.PI) / 180
    const to: [number, number] = [
      100 + 100 * Math.cos(a),
      50 + 100 * Math.sin(a),
    ]
    turn(v.cv, [100, -50], to, true)
    expect(find(v.scene().items, 's')?.rotation).toBe(30)
    turn(v.cv, [100, -50], to)
    // Without Shift: 37° more than the 30 it had.
    expect(find(v.scene().items, 's')?.rotation).toBeCloseTo(67, 1)
  })

  test('turning back to upright leaves no turn', () => {
    const v = showScene(
      scene([shapeItem('s', { w: 200, h: 100, rotation: 90 })])
    )
    v.cv.select(['s'])
    turn(v.cv, [250, 50], [100, -50])
    expect(find(v.scene().items, 's')).not.toHaveProperty('rotation')
  })

  test('a turned object shows its own outline, turned with it', async () => {
    const v = showScene(
      scene([shapeItem('s', { w: 200, h: 100, rotation: 30 })])
    )
    v.cv.select(['s'])
    await nextFrame()
    const box = v.cv.el.querySelector<HTMLElement>('.bd-cv-turn')
    expect(box?.style.display).toBe('')
    expect(box?.style.transform).toContain('rotate(30deg)')
    expect(box?.style.width).toBe('200px')
  })
})

describe('turning keeps the frame an object is in', () => {
  type Place = { x: number; y: number; w: number; h: number; frameId?: string }
  const box = { x: 100, y: 150, w: 400, h: 40 }
  const kinds: [string, (at: Place) => Item][] = [
    ['a shape', (at) => shapeItem('o', at)],
    ['a text', (at) => textItem('o', at)],
    ['a line', (at) => lineItem('o', at)],
    [
      'a picture',
      (at) => picture('o', { ...at, natural: { w: at.w, h: at.h } }),
    ],
  ]
  const manual = (id: string, x: number) =>
    frameItem(id, { x, layoutMode: 'manual', origin: 'user' })

  test.each(kinds)(
    '%s in a frame, turned to stick out of it, stays in it',
    (_kind, make) => {
      const v = showScene(
        scene([manual('f', 0), make({ ...box, frameId: 'f' })])
      )
      v.cv.select(['o'])
      // Centre (300, 170): from straight above to straight right is 90°,
      // which makes it 400 high, past the frame's top and bottom.
      turn(v.cv, [300, 100], [400, 170])
      expect(find(v.scene().items, 'o')).toMatchObject({
        rotation: 90,
        frameId: 'f',
      })
    }
  )

  test.each(kinds)(
    '%s outside a frame, turned to lie wholly in it, stays outside',
    (_kind, make) => {
      // 40 × 400 at 1300, -20, past the frame's top. Turned 90° about its
      // centre (1320, 180), it is 400 × 40 at 1120, 160: inside the frame.
      const v = showScene(
        scene([manual('f', 1000), make({ x: 1300, y: -20, w: 40, h: 400 })])
      )
      v.cv.select(['o'])
      turn(v.cv, [1320, 100], [1420, 180])
      const it = find(v.scene().items, 'o')
      expect(it?.rotation).toBe(90)
      expect(it?.frameId).toBeUndefined()
    }
  )
})

describe('typing in a turned text', () => {
  const open = () => {
    const v = showScene(scene([textItem('t', { text: 'old', rotation: 45 })]))
    elOf(v.cv, 't')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    const body = v.cv.el.querySelector<HTMLElement>(
      '.bd-cv-textpop [contenteditable]'
    )
    if (!body) throw new Error('no box to type in')
    return { v, body }
  }

  test('a double click opens a box with its words; Enter keeps the new ones, its size stays', () => {
    const { v, body } = open()
    expect(body.textContent).toBe('old')
    body.textContent = 'new words'
    body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(find(v.scene().items, 't')).toMatchObject({
      text: 'new words',
      h: 82,
      rotation: 45,
    } satisfies Partial<TextItem>)
    expect(v.cv.el.querySelector('.bd-cv-textpop')).toBeNull()
  })

  test('Esc closes it and keeps the old words; the input method keeps its Enter', () => {
    const { v, body } = open()
    body.textContent = 'changed'
    body.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        isComposing: true,
      })
    )
    expect(v.cv.el.querySelector('.bd-cv-textpop')).not.toBeNull()
    body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    expect((find(v.scene().items, 't') as TextItem).text).toBe('old')
    expect(v.cv.el.querySelector('.bd-cv-textpop')).toBeNull()
    expect(v.edits).toHaveLength(0)
  })
})

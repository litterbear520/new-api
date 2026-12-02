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
import {
  cleanUp,
  frameItem,
  groupItem,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { key, menuOf, pick, shown } from './canvas-page.fixture'

/*
 * Restacking (C-37): to the front, one up, one down, to the back, from
 * ⌘⇧] ⌘] ⌘[ ⌘⇧[ or the menu; what a group holds goes with it, and a
 * locked object stays where it is.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

/** The objects' elements as they stack, bottom first. */
const drawnOrder = (cv: CanvasApi) =>
  [...cv.el.querySelectorAll<HTMLElement>('.bd-cv-nodes > [data-cv-id]')].map(
    (el) => el.dataset.cvId
  )

/** ⌘] or ⌘[ (with Shift the key reads } or {). */
function bracket(right: boolean, shift = false) {
  const [plain, shifted] = right ? [']', '}'] : ['[', '{']
  return key(shift ? shifted : plain, {
    code: right ? 'BracketRight' : 'BracketLeft',
    metaKey: true,
    shiftKey: shift,
  })
}

const start = () =>
  showScene(
    scene([
      shapeItem('a'),
      shapeItem('b', { x: 50 }),
      shapeItem('c', { x: 100 }),
      shapeItem('d', { x: 150 }),
    ])
  )

describe('restacking', () => {
  test('⌘⇧] to the front, ⌘[ one down, ⌘] one up, ⌘⇧[ to the back', () => {
    const v = start()
    const ids = () => v.scene().items.map((it) => it.id)
    v.cv.select(['a'])
    v.cv.el.focus()
    expect(bracket(true, true).defaultPrevented).toBe(true)
    expect(ids()).toEqual(['b', 'c', 'd', 'a'])
    bracket(false)
    expect(ids()).toEqual(['b', 'c', 'a', 'd'])
    bracket(true)
    expect(ids()).toEqual(['b', 'c', 'd', 'a'])
    bracket(false, true)
    expect(ids()).toEqual(['a', 'b', 'c', 'd'])
    // Drawn in that order.
    expect(drawnOrder(v.cv)).toEqual(['a', 'b', 'c', 'd'])
    expect(v.edits).toHaveLength(4)
  })

  test('from the menu', () => {
    const v = start()
    menuOf(v.cv, shown(v.cv, 'b'))
    pick(v.cv, 'Bring to front')
    expect(drawnOrder(v.cv)).toEqual(['a', 'c', 'd', 'b'])
    menuOf(v.cv, shown(v.cv, 'b'))
    pick(v.cv, 'Send to back')
    expect(drawnOrder(v.cv)).toEqual(['b', 'a', 'c', 'd'])
    menuOf(v.cv, shown(v.cv, 'b'))
    pick(v.cv, 'Bring forward')
    expect(drawnOrder(v.cv)).toEqual(['a', 'b', 'c', 'd'])
    menuOf(v.cv, shown(v.cv, 'c'))
    pick(v.cv, 'Send backward')
    expect(drawnOrder(v.cv)).toEqual(['a', 'c', 'b', 'd'])
  })

  test('a group takes what it holds; a locked object stays', () => {
    const v = showScene(
      scene([
        groupItem('g'),
        shapeItem('m1', { frameId: 'g' }),
        shapeItem('m2', { frameId: 'g', x: 300 }),
        shapeItem('top', { x: 900 }),
        shapeItem('locked', { x: 1200, locked: true }),
      ])
    )
    v.cv.el.focus()
    v.cv.select(['g'])
    bracket(true, true)
    expect(v.scene().items.map((it) => it.id)).toEqual([
      'top',
      'locked',
      'g',
      'm1',
      'm2',
    ])
    v.cv.select(['locked'])
    bracket(false, true)
    expect(v.scene().items[1].id).toBe('locked')
  })

  test('a member sent behind its frame stays there when something else moves', () => {
    const v = showScene(
      scene([
        frameItem('f', {
          origin: 'user',
          layoutMode: 'manual',
          w: 1024,
          h: 1024,
        }),
        shapeItem('member', { frameId: 'f', x: 100, y: 100 }),
        textItem('other', { x: 2000 }),
      ])
    )
    const ids = () => v.scene().items.map((it) => it.id)
    v.cv.select(['member'])
    v.cv.el.focus()
    bracket(false, true)
    expect(ids()).toEqual(['member', 'f', 'other'])
    v.cv.select(['other'])
    key('ArrowRight')
    expect(ids()).toEqual(['member', 'f', 'other'])
    expect(v.scene().items[2].x).toBe(2001)
  })

  test('frames restack among frames', () => {
    const v = showScene(scene([frameItem('f1'), frameItem('f2', { y: 1000 })]))
    v.cv.select(['f1'])
    v.cv.el.focus()
    bracket(true, true)
    const frames = [
      ...v.cv.el.querySelectorAll<HTMLElement>(
        '.bd-cv-nodes > [data-cv-group]'
      ),
    ].map((el) => el.dataset.cvGroup)
    expect(frames).toEqual(['f2', 'f1'])
  })
})

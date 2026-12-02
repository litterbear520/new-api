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
  drag,
  groupItem,
  pointer,
  scene,
  selected,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { key, shown } from './canvas-page.fixture'

/*
 * Groups (C-21 to C-23): ⌘G puts two or more selected objects into a
 * group, ⌘⇧G lets them out where they are; groups nest; a group left
 * empty goes away.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

const find = (items: readonly Item[], id: string) =>
  items.find((it) => it.id === id)
const groups = (items: readonly Item[]) =>
  items.filter((it) => it.kind === 'group')
const group = () => key('g', { metaKey: true })
const ungroup = () => key('g', { metaKey: true, shiftKey: true })

describe('grouping', () => {
  test('⌘G groups the selection; the group is selected and moves as one', () => {
    const v = showScene(scene([shapeItem('s'), textItem('t', { x: 400 })]))
    v.cv.select(['s', 't'])
    v.cv.el.focus()
    expect(group().defaultPrevented).toBe(true)
    const [g] = groups(v.scene().items)
    expect(g).toMatchObject({ x: 0, y: 0, w: 660, h: 145 })
    expect(find(v.scene().items, 's')?.frameId).toBe(g.id)
    expect(find(v.scene().items, 't')?.frameId).toBe(g.id)
    expect(selected(v.cv)).toEqual([g.id])
    // A press on a member takes the whole group along.
    drag(v.cv, shown(v.cv, 't'), [410, 10], [460, 60])
    expect(find(v.scene().items, 's')).toMatchObject({ x: 50, y: 50 })
    expect(find(v.scene().items, 't')).toMatchObject({ x: 450, y: 50 })
  })

  test('one object, or a locked one among them, makes no group', () => {
    const v = showScene(
      scene([shapeItem('s'), shapeItem('locked', { x: 400, locked: true })])
    )
    v.cv.el.focus()
    for (const sel of [['s'], ['s', 'locked']]) {
      v.cv.select(sel)
      group()
      expect(groups(v.scene().items), sel.join()).toEqual([])
    }
    expect(v.edits).toHaveLength(0)
  })

  test('⌘⇧G lets the objects out where they are, selected', () => {
    const v = showScene(
      scene([
        groupItem('g'),
        shapeItem('m1', { frameId: 'g', x: 10, y: 20 }),
        shapeItem('m2', { frameId: 'g', x: 400 }),
      ])
    )
    v.cv.select(['g'])
    v.cv.el.focus()
    ungroup()
    const items = v.scene().items
    expect(groups(items)).toEqual([])
    expect(find(items, 'm1')).toMatchObject({ x: 10, y: 20 })
    expect(find(items, 'm1')).not.toHaveProperty('frameId')
    expect(selected(v.cv)).toEqual(['m1', 'm2'])
  })

  test('groups nest, and come apart one level at a time', () => {
    const v = showScene(
      scene([
        groupItem('inner'),
        shapeItem('m1', { frameId: 'inner' }),
        shapeItem('m2', { frameId: 'inner', x: 300 }),
        textItem('t', { x: 900 }),
      ])
    )
    v.cv.select(['inner', 't'])
    v.cv.el.focus()
    group()
    const outer = groups(v.scene().items).find((g) => g.id !== 'inner')
    expect(find(v.scene().items, 'inner')?.frameId).toBe(outer?.id)
    expect(find(v.scene().items, 'm1')?.frameId).toBe('inner')
    ungroup()
    expect(find(v.scene().items, 'inner')).not.toHaveProperty('frameId')
    expect(find(v.scene().items, 'm1')?.frameId).toBe('inner')
  })

  test('a click picks the group, a second click the object inside it', () => {
    const v = showScene(
      scene([
        groupItem('g'),
        shapeItem('m1', { frameId: 'g' }),
        shapeItem('m2', { frameId: 'g', x: 400 }),
      ])
    )
    const m2 = shown(v.cv, 'm2')
    pointer(m2, 'pointerdown', 410, 10)
    pointer(v.cv.el, 'pointerup', 410, 10)
    expect(selected(v.cv)).toEqual(['g'])
    pointer(m2, 'pointerdown', 410, 10)
    pointer(v.cv.el, 'pointerup', 410, 10)
    expect(selected(v.cv)).toEqual(['m2'])
  })

  test('a group left empty goes away (C-23)', () => {
    const v = showScene(
      scene([groupItem('g'), shapeItem('m1', { frameId: 'g' })])
    )
    v.cv.select(['m1'])
    v.cv.el.focus()
    key('Delete')
    expect(v.scene().items).toEqual([])
  })
})

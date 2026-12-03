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
import { LAY } from '../lib/scene/layout'
import type { FrameItem, Item } from '../types'
import {
  cleanUp,
  drag,
  groupItem,
  lineItem,
  nextFrame,
  picture,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { key, shown } from './canvas-page.fixture'

/*
 * The selection's toolbar for objects that are not pictures (C-59 to
 * C-61, C-63, C-24): the page's controls first (propsSlot), then the
 * actions; under a text, shape, line or group, above it near the bottom;
 * gone while the selection is dragged, turned or resized and while only
 * looking. Several objects: 自动整理 lays them out in a new auto frame.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

const settle = () => new Promise((r) => setTimeout(r, 400))
const tb = (cv: CanvasApi) => {
  const el = cv.el.querySelector<HTMLElement>('.bd-cv-tb')
  if (!el) throw new Error('no toolbar')
  return el
}
const acts = (cv: CanvasApi) =>
  [...tb(cv).querySelectorAll<HTMLElement>('[data-act]')].map(
    (b) => b.dataset.act
  )
const on = (cv: CanvasApi) => tb(cv).classList.contains('is-on')
/** Where the toolbar's top-left corner is (screen px). */
const at = (cv: CanvasApi) => {
  const m = /translate3d\((-?[\d.]+)px,\s*(-?[\d.]+)px/.exec(
    tb(cv).style.transform
  )
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null
}
async function showing(cv: CanvasApi, ids: string[]) {
  cv.select(ids)
  await settle()
  await nextFrame()
}
const find = (items: readonly Item[], id: string) =>
  items.find((it) => it.id === id)

describe('one object', () => {
  test('a text: the page’s slot first, then 复制, 导出所选, 删除 and the menu', async () => {
    const v = showScene(scene([textItem('t', { x: 100, y: 100 })]))
    await showing(v.cv, ['t'])
    expect(on(v.cv)).toBe(true)
    expect(tb(v.cv).firstElementChild).toBe(v.cv.propsSlot)
    expect(acts(v.cv)).toEqual([
      'duplicate',
      'export-selection',
      'delete',
      'more',
    ])
    expect(tb(v.cv).getAttribute('aria-label')).toBe('Selected object tools')
    // A picture's toolbar keeps its name.
    v.set(
      scene([
        textItem('t'),
        picture('p', { x: 400, natural: { w: 200, h: 200 } }),
      ])
    )
    await showing(v.cv, ['p'])
    expect(tb(v.cv).getAttribute('aria-label')).toBe('Picture actions')
  })

  test('a group lets its objects out; locked, nothing that changes it', async () => {
    const items = [
      groupItem('g'),
      shapeItem('a', { frameId: 'g' }),
      lineItem('b', { frameId: 'g', x: 400 }),
    ]
    const v = showScene(scene(items))
    await showing(v.cv, ['g'])
    expect(acts(v.cv)).toEqual([
      'ungroup',
      'duplicate',
      'export-selection',
      'delete',
      'more',
    ])
    tb(v.cv).querySelector<HTMLElement>('[data-act="ungroup"]')?.click()
    expect(find(v.scene().items, 'g')).toBeUndefined()
    v.set(scene([{ ...items[0], locked: true }, items[1], items[2]]))
    await showing(v.cv, ['g'])
    expect(acts(v.cv)).toEqual(['duplicate', 'export-selection', 'more'])
  })

  test('under the selection; above it when the bottom bars are near (C-63)', async () => {
    const v = showScene(scene([shapeItem('s', { x: 100, y: 100 })]))
    await showing(v.cv, ['s'])
    // The shape ends at y 245 on screen (camera at 0, 0, 100%).
    expect(at(v.cv)?.y).toBeGreaterThan(245)
    v.set(scene([shapeItem('s', { x: 100, y: 480 })]))
    v.cv.select([])
    await showing(v.cv, ['s'])
    expect(at(v.cv)?.y).toBeLessThan(480)
  })

  test('gone while the selection is dragged; back once it is let go', async () => {
    const v = showScene(scene([shapeItem('s', { x: 100, y: 100 })]))
    await showing(v.cv, ['s'])
    drag(v.cv, shown(v.cv, 's'), [150, 150], [260, 220], false)
    await nextFrame()
    expect(on(v.cv)).toBe(false)
    v.cv.el.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: 260,
        clientY: 220,
        pointerId: 1,
      })
    )
    await settle()
    await nextFrame()
    expect(on(v.cv)).toBe(true)
  })

  test('while only looking: none for a text, a picture keeps its own', async () => {
    const v = showScene(
      scene([
        textItem('t'),
        picture('p', { x: 400, natural: { w: 200, h: 200 } }),
      ]),
      { readOnly: true }
    )
    await showing(v.cv, ['t'])
    expect(on(v.cv)).toBe(false)
    await showing(v.cv, ['p'])
    expect(on(v.cv)).toBe(true)
    expect(acts(v.cv)).toContain('download')
  })

  test('the page’s controls change size: the toolbar is centred again', async () => {
    const v = showScene(scene([shapeItem('s', { x: 100, y: 100 })]))
    await showing(v.cv, ['s'])
    const x0 = at(v.cv)?.x ?? 0
    let width = 0
    Object.defineProperty(tb(v.cv), 'offsetWidth', { get: () => width })
    width = 200
    v.cv.propsSlot.append(document.createElement('input'))
    await Promise.resolve()
    await nextFrame()
    expect(at(v.cv)?.x).toBe(x0 - 100)
  })

  test('a field in the slot keeps the focus while the actions are rebuilt', async () => {
    const v = showScene(scene([textItem('t')]))
    await showing(v.cv, ['t'])
    const field = document.createElement('input')
    v.cv.propsSlot.append(field)
    field.focus()
    v.cv.setLabels({ duplicate: 'Copy it' })
    await nextFrame()
    expect(document.activeElement).toBe(field)
  })

  test('select() and a new project tell the page the selection', () => {
    const onSelect = vi.fn()
    const v = showScene(scene([textItem('t')]), { onSelect })
    v.cv.select(['t'])
    expect(onSelect).toHaveBeenLastCalledWith(['t'])
    v.cv.reset(scene([]), null)
    expect(onSelect).toHaveBeenLastCalledWith([])
  })
})

describe('words in a shape', () => {
  test('shown in the middle; changed and taken away with the scene', () => {
    const v = showScene(scene([shapeItem('s', { text: 'Sale' })]))
    const words = () => shown(v.cv, 's').querySelector('.bd-cv-shape-text')
    expect(words()?.textContent).toBe('Sale')
    v.set(scene([shapeItem('s', { text: 'Sold out' })]))
    expect(words()?.textContent).toBe('Sold out')
    v.set(scene([shapeItem('s')]))
    expect(words()?.textContent ?? '').toBe('')
  })
})

describe('several objects (C-60, C-24)', () => {
  const two = () => [
    shapeItem('a', { x: 0, y: 0 }),
    textItem('b', { x: 600, y: 300 }),
  ]

  test('自动整理 and 编组 when they can go into one, with copies and 删除', async () => {
    const v = showScene(scene(two()))
    await showing(v.cv, ['a', 'b'])
    expect(acts(v.cv)).toEqual([
      'arrange',
      'group',
      'duplicate',
      'export-selection',
      'delete',
    ])
    v.set(scene([{ ...two()[0], locked: true }, two()[1]]))
    await showing(v.cv, ['a', 'b'])
    expect(acts(v.cv)).not.toContain('arrange')
    expect(acts(v.cv)).not.toContain('group')
  })

  test('自动整理: a new auto frame lays them out from where they began, selected', async () => {
    const v = showScene(scene(two()))
    await showing(v.cv, ['a', 'b'])
    tb(v.cv).querySelector<HTMLElement>('[data-act="arrange"]')?.click()
    const f = v.scene().items.find((it): it is FrameItem => it.kind === 'frame')
    if (!f) throw new Error('no frame')
    expect(f.layoutMode).toBe('auto')
    expect(v.cv.getSelection()).toEqual([f.id])
    const a = find(v.scene().items, 'a')
    const b = find(v.scene().items, 'b')
    expect([a?.frameId, b?.frameId]).toEqual([f.id, f.id])
    // In a row, left to right, inside the frame's padding.
    expect(a?.x).toBe(f.x + LAY.pad)
    expect(b?.y).toBe(f.y + LAY.pad)
    expect((b?.x ?? 0) > (a?.x ?? 0) + 220).toBe(true)
    expect(f.x).toBe(-LAY.pad)
    expect(f.y).toBe(-LAY.pad)
    expect(v.edits).toHaveLength(1)
  })

  test('the toolbar hides while several objects are carried', async () => {
    const v = showScene(scene(two()))
    await showing(v.cv, ['a', 'b'])
    expect(on(v.cv)).toBe(true)
    drag(v.cv, shown(v.cv, 'a'), [50, 50], [150, 150], false)
    await nextFrame()
    expect(on(v.cv)).toBe(false)
    key('Escape')
  })
})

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

import { MAX_ITEMS } from '../lib/scene/layout'
import type { Item } from '../types'
import {
  cleanUp,
  elOf,
  frameItem,
  groupItem,
  picture,
  scene,
  selected,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { key, menuOf, pick } from './canvas-page.fixture'

/*
 * Copies (C-39): ⌘D puts a copy with everything inside it 25 right and
 * down; ⌘C and ⌘V paste copies on the same project's canvas, around the
 * middle of the view. Pictures on the clipboard still upload. Copies
 * count against the limit of objects.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

/** A clipboard as a copy or paste event carries it. */
function clipboard(start: Record<string, string> = {}, files: File[] = []) {
  const data = new Map(Object.entries(start))
  return {
    files,
    get types() {
      return [...data.keys(), ...(files.length ? ['Files'] : [])]
    },
    getData: (t: string) => data.get(t) ?? '',
    setData: (t: string, v: string) => {
      data.set(t, v)
    },
    data,
  }
}

function fire(type: 'copy' | 'paste', cb: ReturnType<typeof clipboard>) {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(e, 'clipboardData', { value: cb })
  ;(document.activeElement ?? document.body).dispatchEvent(e)
  return e
}

const copies = (
  v: { scene: () => { items: readonly Item[] } },
  ids: string[]
) => v.scene().items.filter((it) => !ids.includes(it.id))

describe('⌘D', () => {
  test('copies the selection with what it holds, 25 right and down, selected', () => {
    const v = showScene(
      scene([
        groupItem('g'),
        shapeItem('m1', { frameId: 'g' }),
        textItem('m2', { frameId: 'g', x: 300 }),
      ])
    )
    v.cv.select(['g'])
    v.cv.el.focus()
    expect(key('d', { metaKey: true }).defaultPrevented).toBe(true)
    const made = copies(v, ['g', 'm1', 'm2'])
    expect(made.map((it) => it.kind)).toEqual(['group', 'shape', 'text'])
    const [g2, s2, t2] = made
    expect(g2).toMatchObject({ x: 25, y: 25 })
    expect(s2).toMatchObject({ x: 25, y: 25, frameId: g2.id })
    expect(t2).toMatchObject({ x: 325, y: 25, frameId: g2.id })
    expect(selected(v.cv)).toEqual([g2.id])
  })

  test('the menu makes a copy too; a set copies with its finished pictures only', () => {
    const v = showScene(
      scene([
        frameItem('set'),
        picture('a', { frameId: 'set' }),
        picture('w', { frameId: 'set', status: 'pending', img: undefined }),
      ])
    )
    v.cv.select(['set'])
    menuOf(v.cv, v.cv.el.querySelector('[data-cv-title="set"]') ?? v.cv.el)
    pick(v.cv, 'Make a copy')
    const made = copies(v, ['set', 'a', 'w'])
    expect(made.map((it) => it.kind)).toEqual(['frame', 'image'])
    expect(made[1]).toMatchObject({ frameId: made[0].id, status: 'ready' })
  })
})

describe('⌘C and ⌘V', () => {
  test('copy marks the clipboard; paste puts copies around the middle of the view', () => {
    const v = showScene(scene([shapeItem('s', { x: 2000, y: 2000 })]))
    v.cv.select(['s'])
    v.cv.el.focus()
    const cb = clipboard({ 'text/plain': 'old text' })
    expect(fire('copy', cb).defaultPrevented).toBe(true)
    expect(cb.data.get('application/x-bear-draw-objects')).toBeTruthy()
    expect(fire('paste', cb).defaultPrevented).toBe(true)
    const [one] = copies(v, ['s'])
    // Its centre in the middle of the 1000 × 600 view.
    expect(one).toMatchObject({ kind: 'shape', x: 390, y: 228 })
    expect(selected(v.cv)).toEqual([one.id])
    // Each paste after that a little further down and right.
    fire('paste', cb)
    expect(copies(v, ['s', one.id])[0]).toMatchObject({ x: 415, y: 253 })
  })

  test('something else copied since: nothing pasted', () => {
    const v = showScene(scene([shapeItem('s')]))
    v.cv.select(['s'])
    v.cv.el.focus()
    fire('copy', clipboard())
    expect(
      fire('paste', clipboard({ 'text/plain': 'hi' })).defaultPrevented
    ).toBe(false)
    expect(v.scene().items).toHaveLength(1)
  })

  test('pictures on the clipboard still go up as before', () => {
    const onAction = vi.fn()
    const v = showScene(scene([shapeItem('s')]), { onAction })
    v.cv.select(['s'])
    v.cv.el.focus()
    fire('copy', clipboard())
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    fire('paste', clipboard({}, [file]))
    expect(onAction).toHaveBeenCalledWith(
      'drop-files',
      expect.objectContaining({ files: [file] })
    )
    expect(v.scene().items).toHaveLength(1)
  })

  test('the empty canvas menu pastes too', () => {
    const v = showScene(scene([shapeItem('s')]))
    v.cv.select(['s'])
    v.cv.el.focus()
    fire('copy', clipboard())
    expect(menuOf(v.cv, v.cv.el)).toContain('Paste')
    pick(v.cv, 'Paste')
    expect(v.scene().items).toHaveLength(2)
  })

  test('another project: nothing to paste', () => {
    const v = showScene(scene([shapeItem('s')]))
    v.cv.select(['s'])
    v.cv.el.focus()
    const cb = clipboard()
    fire('copy', cb)
    v.cv.reset(scene([]), { x: 0, y: 0, s: 1 })
    v.set(scene([]))
    v.cv.el.focus()
    fire('paste', cb)
    expect(v.scene().items).toHaveLength(0)
  })
})

describe('复制 in the menu', () => {
  /** The system clipboard; the browser's copy command writes it through a copy event. */
  let system = clipboard()
  beforeEach(() => {
    system = clipboard({ 'text/plain': 'copied before' })
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: (command: string) => {
        if (command !== 'copy') return false
        const e = fire('copy', system)
        if (!e.defaultPrevented) system = clipboard()
        return true
      },
    })
  })
  afterEach(() => {
    Reflect.deleteProperty(document, 'execCommand')
  })

  function copyFromMenu(v: ReturnType<typeof showScene>, id: string) {
    v.cv.select([id])
    const target = elOf(v.cv, id)
    if (!target) throw new Error(`${id} not shown`)
    menuOf(v.cv, target)
    pick(v.cv, 'Copy')
    v.cv.el.focus()
  }

  test('marks the clipboard as ⌘C does: ⌘V then pastes the copies', () => {
    const v = showScene(scene([shapeItem('s', { x: 2000, y: 2000 })]))
    copyFromMenu(v, 's')
    expect(system.data.get('application/x-bear-draw-objects')).toBeTruthy()
    expect(fire('paste', system).defaultPrevented).toBe(true)
    expect(copies(v, ['s'])).toHaveLength(1)
  })

  test('text copied somewhere else since: ⌘V leaves the canvas as it is', () => {
    const v = showScene(scene([shapeItem('s')]))
    copyFromMenu(v, 's')
    const e = fire('paste', clipboard({ 'text/plain': 'from another app' }))
    expect(e.defaultPrevented).toBe(false)
    expect(v.scene().items).toHaveLength(1)
  })

  test('a picture copied somewhere else since: ⌘V puts that picture up', () => {
    const onAction = vi.fn()
    const v = showScene(scene([shapeItem('s')]), { onAction })
    copyFromMenu(v, 's')
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    fire('paste', clipboard({}, [file]))
    expect(onAction).toHaveBeenCalledWith(
      'drop-files',
      expect.objectContaining({ files: [file] })
    )
    expect(v.scene().items).toHaveLength(1)
  })

  test('a browser without the copy command still pastes from the menu', () => {
    Reflect.deleteProperty(document, 'execCommand')
    const v = showScene(scene([shapeItem('s')]))
    copyFromMenu(v, 's')
    menuOf(v.cv, v.cv.el)
    pick(v.cv, 'Paste')
    expect(v.scene().items).toHaveLength(2)
  })
})

describe('copies of pictures that are not finished', () => {
  test.each(['failed', 'stopped', 'pending'] as const)(
    'a %s picture is not copied, by ⌘D or by ⌘C and ⌘V',
    (status) => {
      const v = showScene(
        scene([
          shapeItem('s'),
          picture('x', { x: 1000, status, img: undefined }),
        ])
      )
      v.cv.select(['s', 'x'])
      v.cv.el.focus()
      key('d', { metaKey: true })
      expect(copies(v, ['s', 'x']).map((it) => it.kind)).toEqual(['shape'])
      const cb = clipboard()
      fire('copy', cb)
      fire('paste', cb)
      const kinds = copies(v, ['s', 'x']).map((it) => it.kind)
      expect(kinds).toEqual(['shape', 'shape'])
    }
  )

  test('a set copies with its finished pictures only', () => {
    const v = showScene(
      scene([
        frameItem('set'),
        picture('a', { frameId: 'set' }),
        picture('f', { frameId: 'set', status: 'failed', img: undefined }),
        picture('st', { frameId: 'set', status: 'stopped' }),
      ])
    )
    v.cv.select(['set'])
    v.cv.el.focus()
    key('d', { metaKey: true })
    const made = copies(v, ['set', 'a', 'f', 'st'])
    expect(made.map((it) => it.kind)).toEqual(['frame', 'image'])
    expect(made[1]).toMatchObject({ status: 'ready', img: { id: 'img-a' } })
  })
})

describe('the limit of objects', () => {
  test('a copy past 1,000 objects is not made, and says so', () => {
    const many = Array.from({ length: MAX_ITEMS - 1 }, (_, k) =>
      shapeItem(`s${k}`, { x: k * 10 })
    )
    const v = showScene(
      scene([
        ...many,
        groupItem('g'),
        shapeItem('m', { frameId: 'g', x: -500 }),
      ])
    )
    expect(v.scene().items).toHaveLength(MAX_ITEMS + 1)
    v.cv.select(['g'])
    v.cv.el.focus()
    key('d', { metaKey: true })
    expect(v.scene().items).toHaveLength(MAX_ITEMS + 1)
    expect(v.cv.el.querySelector('.bd-cv-toast')?.textContent).toBe(
      'At most 1,000 objects'
    )
    fire('copy', clipboard())
    fire('paste', clipboard())
    expect(v.scene().items).toHaveLength(MAX_ITEMS + 1)
  })

  test('below the limit the copy is made', () => {
    const many = Array.from({ length: MAX_ITEMS - 4 }, (_, k) =>
      shapeItem(`s${k}`, { x: k * 10 })
    )
    const v = showScene(
      scene([
        ...many,
        groupItem('g'),
        shapeItem('m', { frameId: 'g', x: -500 }),
      ])
    )
    v.cv.select(['g'])
    v.cv.el.focus()
    key('d', { metaKey: true })
    expect(v.scene().items).toHaveLength(MAX_ITEMS)
  })
})

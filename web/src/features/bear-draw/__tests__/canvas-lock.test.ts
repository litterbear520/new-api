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
import type { Item, Scene } from '../types'
import {
  cleanUp,
  drag,
  frameItem,
  groupItem,
  nextFrame,
  picture,
  pointer,
  scene,
  selected,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { closePages, key, menuOf, pick, shown } from './canvas-page.fixture'

/*
 * Locking (C-38): a locked object can be selected, but not moved,
 * resized, turned, deleted or edited. 锁定 and 解锁 are in the menu.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  closePages()
  vi.restoreAllMocks()
})

const find = (items: readonly Item[], id: string) =>
  items.find((it) => it.id === id)

async function handlesShown(cv: CanvasApi): Promise<number> {
  await nextFrame()
  return [...cv.el.querySelectorAll<HTMLElement>('.bd-cv-hd')].filter(
    (h) => h.style.display !== 'none'
  ).length
}

describe('locking', () => {
  test('the menu locks the selection and then offers to unlock it', () => {
    const v = showScene(scene([shapeItem('s'), textItem('t', { x: 400 })]))
    v.cv.select(['s', 't'])
    menuOf(v.cv, shown(v.cv, 's'))
    pick(v.cv, 'Lock')
    expect(find(v.scene().items, 's')?.locked).toBe(true)
    expect(find(v.scene().items, 't')?.locked).toBe(true)
    expect(menuOf(v.cv, shown(v.cv, 's'))).toContain('Unlock')
    pick(v.cv, 'Unlock')
    expect(find(v.scene().items, 's')).not.toHaveProperty('locked')
  })

  test('a locked object is selected by a click but does not move', () => {
    const v = showScene(
      scene([
        shapeItem('s', { locked: true }),
        picture('p', { x: 600, locked: true }),
      ])
    )
    drag(v.cv, shown(v.cv, 's'), [10, 10], [210, 110])
    expect(selected(v.cv)).toEqual(['s'])
    expect(find(v.scene().items, 's')).toMatchObject({ x: 0, y: 0 })
    drag(v.cv, shown(v.cv, 'p'), [700, 100], [900, 300])
    expect(selected(v.cv)).toEqual(['p'])
    expect(find(v.scene().items, 'p')).toMatchObject({ x: 600, y: 0 })
  })

  test('a locked object has no resize or rotation handles', async () => {
    const v = showScene(
      scene([
        shapeItem('s', { locked: true }),
        picture('p', { x: 600, locked: true }),
        frameItem('f', {
          y: 2000,
          origin: 'user',
          layoutMode: undefined,
          locked: true,
        }),
      ])
    )
    for (const id of ['s', 'p', 'f']) {
      v.cv.select([id])
      expect(await handlesShown(v.cv), id).toBe(0)
    }
  })

  test('Delete leaves it; other selected objects go', () => {
    const v = showScene(
      scene([shapeItem('locked', { locked: true }), shapeItem('s', { x: 400 })])
    )
    v.cv.select(['locked', 's'])
    v.cv.el.focus()
    key('Delete')
    expect(v.scene().items.map((it) => it.id)).toEqual(['locked'])
  })

  test('a locked text is not typed in; a locked frame is not renamed', () => {
    const v = showScene(
      scene([
        textItem('t', { locked: true }),
        frameItem('f', { y: 1000, locked: true }),
      ])
    )
    shown(v.cv, 't').dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    expect(v.cv.el.querySelector('[contenteditable]')).toBeNull()
    v.cv.el
      .querySelector('[data-cv-title="f"]')
      ?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(v.cv.el.querySelector('[contenteditable]')).toBeNull()
  })
})

describe('inside something locked', () => {
  /** A locked group holding a shape, a text and a picture, and a locked frame with a shape. */
  const held = () =>
    scene([
      groupItem('g', { locked: true }),
      shapeItem('s', { frameId: 'g' }),
      textItem('t', { frameId: 'g', x: 300 }),
      picture('p', { frameId: 'g', x: 700 }),
      frameItem('f', {
        layoutMode: 'manual',
        x: 0,
        y: 1200,
        w: 600,
        h: 600,
        locked: true,
      }),
      shapeItem('fs', { frameId: 'f', x: 20, y: 1220 }),
    ])

  test('a member clicked into is selected but does not move', () => {
    const v = showScene(held(), { camera: { x: 0, y: 0, s: 0.5 } })
    // The first click selects the group, the second the member.
    for (const [id, at] of [
      ['s', [5, 5]],
      ['p', [355, 5]],
    ] as const) {
      v.cv.select(['g'])
      drag(v.cv, shown(v.cv, id), [at[0], at[1]], [at[0], at[1]])
      expect(selected(v.cv), id).toEqual([id])
      drag(v.cv, shown(v.cv, id), [at[0], at[1]], [at[0] + 200, at[1] + 100])
      expect(selected(v.cv), id).toEqual([id])
    }
    v.cv.select(['fs'])
    drag(v.cv, shown(v.cv, 'fs'), [15, 615], [215, 715])
    expect(find(v.scene().items, 's')).toMatchObject({ x: 0, y: 0 })
    expect(find(v.scene().items, 'p')).toMatchObject({ x: 700, y: 0 })
    expect(find(v.scene().items, 'fs')).toMatchObject({ x: 20, y: 1220 })
  })

  test('members have no handles, do not nudge, delete or restack', async () => {
    const v = showScene(held())
    const before = v.scene()
    for (const id of ['s', 't', 'p', 'fs']) {
      v.cv.select([id])
      expect(await handlesShown(v.cv), id).toBe(0)
      v.cv.el.focus()
      key('ArrowRight')
      key('}', { code: 'BracketRight', metaKey: true, shiftKey: true })
      key('Delete')
    }
    expect(v.scene()).toBe(before)
    expect(v.scene().items.map((it) => it.id)).toEqual([
      'g',
      's',
      't',
      'p',
      'f',
      'fs',
    ])
  })

  test('a member text is not typed in; the menu offers no delete or lock', () => {
    const v = showScene(held())
    v.cv.select(['t'])
    shown(v.cv, 't').dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    expect(v.cv.el.querySelector('[contenteditable]')).toBeNull()
    const items = menuOf(v.cv, shown(v.cv, 't'))
    expect(items).not.toContain('Delete')
    expect(items).not.toContain('Lock')
    expect(items).not.toContain('Bring to front')
  })
})

/** The scene with `id` locked, as another tab would store it. */
const lockOf = (s: Scene, id: string): Scene => ({
  ...s,
  items: s.items.map((it) => (it.id === id ? { ...it, locked: true } : it)),
})

describe('locked by another tab during a gesture: the release leaves it', () => {
  test('a turn', async () => {
    const v = showScene(scene([shapeItem('s', { w: 200, h: 100 })]))
    v.cv.select(['s'])
    await nextFrame()
    const h = v.cv.el.querySelector<HTMLElement>('[data-cv-rotate]')
    if (!h) throw new Error('no rotation handle')
    pointer(h, 'pointerdown', 100, -50)
    pointer(v.cv.el, 'pointermove', 250, 50)
    await nextFrame()
    v.set(lockOf(v.scene(), 's'))
    pointer(v.cv.el, 'pointerup', 250, 50)
    expect(find(v.scene().items, 's')).toMatchObject({ locked: true })
    expect(find(v.scene().items, 's')?.rotation).toBeUndefined()
  })

  test('a resize of a shape', async () => {
    const v = showScene(scene([shapeItem('s', { x: 100, y: 100 })]))
    v.cv.select(['s'])
    await nextFrame()
    const h = v.cv.el.querySelector<HTMLElement>('[data-cv-handle="se"]')
    if (!h) throw new Error('no handle')
    pointer(h, 'pointerdown', 320, 245)
    pointer(v.cv.el, 'pointermove', 420, 265)
    await nextFrame()
    v.set(lockOf(v.scene(), 's'))
    pointer(v.cv.el, 'pointerup', 420, 265)
    expect(find(v.scene().items, 's')).toMatchObject({ w: 220, h: 145 })
  })

  test('a resize of a picture', async () => {
    const v = showScene(scene([picture('p', { w: 400, h: 400, sized: true })]))
    v.cv.select(['p'])
    await nextFrame()
    const h = v.cv.el.querySelector<HTMLElement>('[data-cv-handle="se"]')
    if (!h) throw new Error('no handle')
    pointer(h, 'pointerdown', 400, 400)
    pointer(v.cv.el, 'pointermove', 600, 600)
    await nextFrame()
    v.set(lockOf(v.scene(), 'p'))
    pointer(v.cv.el, 'pointerup', 600, 600)
    expect(find(v.scene().items, 'p')).toMatchObject({ w: 400, h: 400 })
  })

  test('a text being typed in keeps its words, and shows them', () => {
    const v = showScene(scene([textItem('t', { text: 'old' })]))
    shown(v.cv, 't').dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    const body = v.cv.el.querySelector<HTMLElement>('[contenteditable]')
    if (!body) throw new Error('not typing')
    body.textContent = 'new'
    v.set(lockOf(v.scene(), 't'))
    body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(find(v.scene().items, 't')).toMatchObject({ text: 'old' })
    expect(shown(v.cv, 't').textContent).toBe('old')
  })
})

describe('a locked frame', () => {
  test('takes no picture dropped on it: the picture stays on its own', async () => {
    const v = showScene(
      scene([
        frameItem('set', { locked: true }),
        picture('a', { frameId: 'set' }),
        picture('b', { frameId: 'set' }),
        picture('c', { x: 200, y: 1200 }),
      ]),
      { camera: { x: 0, y: 0, s: 0.25 } }
    )
    const before = v.scene()
    const set = find(before.items, 'set')
    drag(v.cv, shown(v.cv, 'c'), [100, 350], [30, 60], false)
    await nextFrame()
    pointer(v.cv.el, 'pointerup', 30, 60)
    const after = v.scene()
    expect(find(after.items, 'c')?.frameId).toBeUndefined()
    expect(find(after.items, 'set')).toEqual(set)
    for (const id of ['a', 'b']) {
      expect(find(after.items, id)).toBe(find(before.items, id))
    }
  })

  test('with its aspect locked keeps its shape when resized by the handle', async () => {
    const v = showScene(
      scene([
        frameItem('f', {
          w: 400,
          h: 200,
          layoutMode: 'manual',
          aspectLocked: true,
          fixedWidth: true,
          fixedHeight: true,
        }),
      ])
    )
    v.cv.select(['f'])
    await nextFrame()
    const h = v.cv.el.querySelector('[data-cv-handle="se"]')
    if (!h) throw new Error('no handle')
    drag(v.cv, h, [400, 200], [600, 200])
    expect(find(v.scene().items, 'f')).toMatchObject({ w: 600, h: 300 })
  })
})

describe('a locked object in an unlocked frame or group goes with it (as Figma)', () => {
  const held = () =>
    scene([
      groupItem('g'),
      shapeItem('m', { frameId: 'g', x: 0, y: 0 }),
      shapeItem('lk', { frameId: 'g', x: 300, y: 0, locked: true }),
    ])

  test('moved with the group', () => {
    const v = showScene(held())
    drag(v.cv, shown(v.cv, 'm'), [10, 10], [110, 210])
    expect(find(v.scene().items, 'lk')).toMatchObject({ x: 400, y: 200 })
  })

  test('scaled with the group', async () => {
    const v = showScene(held())
    v.cv.select(['g'])
    await nextFrame()
    const h = v.cv.el.querySelector('[data-cv-handle="se"]')
    if (!h) throw new Error('no handle')
    drag(v.cv, h, [520, 145], [1040, 290])
    expect(find(v.scene().items, 'lk')).toMatchObject({ x: 600, w: 440 })
  })

  test('deleted with the group, and with its frame and contents', () => {
    const v = showScene(held())
    v.cv.select(['g'])
    v.cv.el.focus()
    key('Delete')
    expect(v.scene().items).toEqual([])
    cleanUp()
    const f = showScene(
      scene([
        frameItem('f', {
          origin: 'user',
          layoutMode: 'manual',
          w: 1024,
          h: 1024,
        }),
        shapeItem('lk', { frameId: 'f', x: 100, y: 100, locked: true }),
      ])
    )
    f.cv.select(['f'])
    menuOf(f.cv, f.cv.el.querySelector('[data-cv-title="f"]') ?? f.cv.el)
    pick(f.cv, 'Delete frame and contents')
    expect(f.scene().items).toEqual([])
  })
})

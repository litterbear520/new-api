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
import { MAX_ITEMS } from '../lib/scene/layout'
import type { Item, ShapeItem, TextItem } from '../types'
import {
  cleanUp,
  elOf,
  frameItem,
  picture,
  pointer,
  scene,
  selected,
  shapeItem,
  showScene,
  textItem,
  type Shown,
} from './canvas-fixture'

/*
 * Making objects with the tools (T R L F, the ellipse button) and typing
 * text on the canvas: a press puts one where it was, the replica's sizes,
 * one edit each; text goes in only when committed with words in it.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

function press(key: string, opts: KeyboardEventInit = {}) {
  const e = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...opts,
  })
  ;(document.activeElement ?? document.body).dispatchEvent(e)
  return e
}

const toolButton = (cv: CanvasApi, tool: string) =>
  cv.el.querySelector<HTMLButtonElement>(`.bd-cv-tools [data-tool="${tool}"]`)

/** A click on the empty canvas at x, y (screen = world here). */
function click(cv: CanvasApi, x: number, y: number) {
  pointer(cv.el, 'pointerdown', x, y)
  pointer(cv.el, 'pointerup', x, y)
}

const last = (v: Shown): Item | undefined => v.scene().items.at(-1)
const tick = () => new Promise((r) => setTimeout(r, 0))

/** The element being typed in. */
const typing = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('[contenteditable]')

describe('the creation tools', () => {
  test('the tool bar has text, rectangle, ellipse, line and frame, named with their keys', () => {
    const { cv } = showScene(scene([]))
    const names = ['text', 'rect', 'ellipse', 'line', 'frame'].map((t) =>
      toolButton(cv, t)?.getAttribute('aria-label')
    )
    expect(names).toEqual([
      'Text (T)',
      'Rectangle (R)',
      'Ellipse (O)',
      'Line (L)',
      'Frame (F)',
    ])
  })

  test('V H T R O L F pick the tools; M is still 圈选', () => {
    const { cv } = showScene(scene([]))
    cv.el.focus()
    for (const [key, tool] of [
      ['t', 'text'],
      ['r', 'rect'],
      ['o', 'ellipse'],
      ['l', 'line'],
      ['f', 'frame'],
      ['h', 'hand'],
      ['m', 'mark'],
      ['v', 'select'],
    ]) {
      press(key)
      expect(cv.getTool(), key).toBe(tool)
    }
  })

  test('a press with the rectangle tool puts a 220 × 145 rectangle there, selected, as one edit', () => {
    const v = showScene(scene([]))
    v.cv.setTool('rect')
    click(v.cv, 300, 200)
    expect(v.edits).toHaveLength(1)
    const it = last(v) as ShapeItem
    expect(it).toMatchObject({ kind: 'shape', x: 300, y: 200, w: 220, h: 145 })
    expect(it.shape).toBeUndefined()
    expect(selected(v.cv)).toEqual([it.id])
    // One at a time, as in the replica: back to selecting.
    expect(v.cv.getTool()).toBe('select')
    expect(elOf(v.cv, it.id)).not.toBeNull()
  })

  test('the ellipse button makes an ellipse', () => {
    const v = showScene(scene([]))
    toolButton(v.cv, 'ellipse')?.click()
    expect(v.cv.getTool()).toBe('ellipse')
    click(v.cv, 10, 20)
    const it = last(v) as ShapeItem
    expect(it).toMatchObject({
      kind: 'shape',
      shape: 'ellipse',
      w: 220,
      h: 145,
    })
    expect(elOf(v.cv, it.id)?.classList.contains('is-ellipse')).toBe(true)
  })

  test('a line is 220 × 4', () => {
    const v = showScene(scene([]))
    v.cv.setTool('line')
    click(v.cv, 50, 60)
    expect(last(v)).toMatchObject({ kind: 'line', x: 50, y: 60, w: 220, h: 4 })
  })

  test('a frame is 1024 × 1024, laid out by hand, filled, below the rest, and takes in what it covers', () => {
    const v = showScene(
      scene([
        shapeItem('inside', { x: 400, y: 400 }),
        shapeItem('out', { x: 3000 }),
      ])
    )
    v.cv.setTool('frame')
    click(v.cv, 100, 100)
    const s = v.scene()
    const f = s.items[0]
    expect(f).toMatchObject({ kind: 'frame', x: 100, y: 100, w: 1024, h: 1024 })
    expect(f.kind === 'frame' && f.layoutMode).toBeFalsy()
    expect(f.kind === 'frame' && f.color).toBeTruthy()
    const by = (id: string) => s.items.find((it) => it.id === id)
    expect(by('inside')?.frameId).toBe(f.id)
    expect(by('out')?.frameId).toBeUndefined()
    // Not moved: a frame drawn by hand leaves its objects where they are.
    expect(by('inside')).toMatchObject({ x: 400, y: 400 })
  })

  test('a press on an object with a tool still makes a new one', () => {
    const v = showScene(scene([shapeItem('s', { x: 0, y: 0 })]))
    v.cv.setTool('rect')
    const el = elOf(v.cv, 's')
    if (!el) throw new Error('no shape')
    pointer(el, 'pointerdown', 50, 50)
    pointer(v.cv.el, 'pointerup', 50, 50)
    expect(v.scene().items).toHaveLength(2)
    expect(v.scene().items[0]).toMatchObject({ id: 's', x: 0, y: 0 })
  })
})

describe('typing text on the canvas', () => {
  test('the text tool types where pressed; Enter puts the text in, selected, as one edit', async () => {
    const v = showScene(scene([]))
    v.cv.setTool('text')
    click(v.cv, 120, 80)
    await tick()
    const el = typing(v.cv)
    if (!el) throw new Error('not typing')
    expect(document.activeElement).toBe(el)
    // Nothing is in the scene until the text is committed.
    expect(v.edits).toHaveLength(0)
    el.textContent = '真实端到端验收'
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(v.edits).toHaveLength(1)
    const it = last(v) as TextItem
    expect(it).toMatchObject({
      kind: 'text',
      text: '真实端到端验收',
      x: 120,
      y: 80,
      size: 32,
    })
    expect(selected(v.cv)).toEqual([it.id])
    expect(typing(v.cv)).toBeNull()
    expect(elOf(v.cv, it.id)?.textContent).toBe('真实端到端验收')
  })

  test('a new text left empty, or dropped with Esc, puts nothing in', async () => {
    const v = showScene(scene([]))
    v.cv.setTool('text')
    click(v.cv, 0, 0)
    await tick()
    typing(v.cv)?.dispatchEvent(new FocusEvent('blur'))
    v.cv.setTool('text')
    click(v.cv, 0, 0)
    await tick()
    const el = typing(v.cv)
    if (!el) throw new Error('not typing')
    el.textContent = 'gone'
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    expect(v.edits).toHaveLength(0)
    expect(v.scene().items).toHaveLength(0)
    expect(v.cv.el.querySelector('.is-new-text')).toBeNull()
  })

  test('the focus leaving commits what was typed', async () => {
    const v = showScene(scene([]))
    v.cv.setTool('text')
    click(v.cv, 0, 0)
    await tick()
    const el = typing(v.cv)
    if (!el) throw new Error('not typing')
    el.textContent = '标题'
    el.dispatchEvent(new FocusEvent('blur'))
    expect((last(v) as TextItem).text).toBe('标题')
  })

  test('a double click types in a text; Enter changes it as one edit', () => {
    const v = showScene(scene([textItem('t', { text: '旧的' })]))
    elOf(v.cv, 't')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    const el = typing(v.cv)
    if (!el) throw new Error('not typing')
    expect(selected(v.cv)).toEqual(['t'])
    el.textContent = '新的'
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(v.edits).toHaveLength(1)
    expect((v.scene().items[0] as TextItem).text).toBe('新的')
    expect(typing(v.cv)).toBeNull()
  })

  test('Esc puts the old words back and changes nothing', () => {
    const v = showScene(scene([textItem('t', { text: '旧的' })]))
    elOf(v.cv, 't')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    const el = typing(v.cv)
    if (!el) throw new Error('not typing')
    el.textContent = '改了一半'
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    expect(v.edits).toHaveLength(0)
    expect(elOf(v.cv, 't')?.textContent).toBe('旧的')
  })

  test('another tab changed the text while it was typed in: Esc shows their words', () => {
    const t = textItem('t', { text: 'old' })
    const v = showScene(scene([t]))
    elOf(v.cv, 't')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    const el = typing(v.cv)
    if (!el) throw new Error('not typing')
    el.textContent = 'draft'
    v.set(scene([{ ...t, text: 'remote' }]))
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    expect(v.edits).toHaveLength(0)
    expect(elOf(v.cv, 't')?.textContent).toBe('remote')
  })

  test('a text emptied and committed is deleted', () => {
    const v = showScene(scene([textItem('t')]))
    elOf(v.cv, 't')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    const el = typing(v.cv)
    if (!el) throw new Error('not typing')
    el.textContent = '  '
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(v.scene().items).toHaveLength(0)
    expect(elOf(v.cv, 't')).toBeNull()
  })

  test('Enter and Esc while an input method composes stay with it', () => {
    const v = showScene(scene([textItem('t', { text: '旧的' })]))
    elOf(v.cv, 't')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    const el = typing(v.cv)
    if (!el) throw new Error('not typing')
    el.textContent = 'ni'
    for (const key of ['Enter', 'Escape']) {
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key, isComposing: true, bubbles: true })
      )
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key, keyCode: 229, bubbles: true })
      )
    }
    expect(typing(v.cv)).toBe(el)
    expect(v.edits).toHaveLength(0)
    el.textContent = '你'
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect((v.scene().items[0] as TextItem).text).toBe('你')
  })

  test('keys typed into a text are not canvas shortcuts', () => {
    const v = showScene(scene([textItem('t')]))
    elOf(v.cv, 't')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    const el = typing(v.cv)
    el?.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }))
    el?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })
    )
    expect(v.cv.getTool()).toBe('select')
    expect(v.scene().items).toHaveLength(1)
  })

  test('a locked text is not typed in by a double click, and a turned one not in place', () => {
    const v = showScene(
      scene([
        textItem('turned', { rotation: 20 }),
        textItem('locked', { x: 600, locked: true }),
      ])
    )
    elOf(v.cv, 'locked')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    expect(typing(v.cv)).toBeNull()
    elOf(v.cv, 'turned')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    // A turned text is typed in a box over the canvas (canvas-rotate).
    expect(elOf(v.cv, 'turned')?.querySelector('[contenteditable]')).toBeNull()
    expect(typing(v.cv)?.closest('.bd-cv-textpop')).not.toBeNull()
  })
})

describe('only looking', () => {
  test('no creation tools, no keys for them, no typing; every kind still shows', () => {
    const v = showScene(
      scene([
        textItem('t'),
        shapeItem('s', { x: 400 }),
        frameItem('f', { y: 1000 }),
        picture('p', { x: 2000 }),
      ]),
      { readOnly: true }
    )
    for (const t of ['text', 'rect', 'ellipse', 'line', 'frame']) {
      expect(toolButton(v.cv, t)?.hidden, t).toBe(true)
    }
    v.cv.el.focus()
    for (const key of ['t', 'r', 'l', 'f']) press(key)
    v.cv.setTool('rect')
    expect(v.cv.getTool()).toBe('select')
    elOf(v.cv, 't')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    expect(typing(v.cv)).toBeNull()
    for (const id of ['t', 's', 'p']) expect(elOf(v.cv, id), id).not.toBeNull()
    expect(v.edits).toHaveLength(0)
  })

  test('turning only looking on drops a text being typed and puts the tools away', async () => {
    const v = showScene(scene([textItem('t', { text: '旧的' })]))
    elOf(v.cv, 't')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true })
    )
    const el = typing(v.cv)
    if (el) el.textContent = '改了'
    v.cv.setReadOnly(true)
    expect(typing(v.cv)).toBeNull()
    expect(elOf(v.cv, 't')?.textContent).toBe('旧的')
    expect(v.edits).toHaveLength(0)
    v.cv.setReadOnly(false)
    v.cv.setTool('line')
    v.cv.setReadOnly(true)
    expect(v.cv.getTool()).toBe('select')
  })
})

describe('at most 1000 objects', () => {
  const full = () =>
    scene(
      Array.from({ length: MAX_ITEMS }, (_, i) =>
        shapeItem(`s${i}`, { x: (i % 40) * 300, y: Math.floor(i / 40) * 200 })
      )
    )

  test('a new object past the limit is not made; a toast says why', async () => {
    const v = showScene(full())
    for (const tool of ['rect', 'line', 'frame', 'text'] as const) {
      v.cv.setTool(tool)
      click(v.cv, -500, -500)
      await tick()
    }
    expect(v.edits).toHaveLength(0)
    expect(typing(v.cv)).toBeNull()
    expect(v.scene().items).toHaveLength(MAX_ITEMS)
    const toast = v.cv.el.querySelector('.bd-cv-toast')
    expect(toast?.textContent).toBe('At most 1,000 objects')
    expect(toast?.classList.contains('is-on')).toBe(true)
  })

  test('the canvas fills up while a new text is typed: Enter says why it is not put in', async () => {
    const s = full()
    const one = { ...s, items: s.items.slice(1) }
    const v = showScene(one)
    v.cv.setTool('text')
    click(v.cv, -500, -500)
    await tick()
    const el = typing(v.cv)
    if (!el) throw new Error('not typing')
    el.textContent = 'draft'
    // An upload fills the last place meanwhile.
    v.set({ ...one, items: [...one.items, picture('uploaded', { x: -3000 })] })
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(v.scene().items).toHaveLength(MAX_ITEMS)
    expect(v.edits).toHaveLength(0)
    const toast = v.cv.el.querySelector('.bd-cv-toast.is-on')
    expect(toast?.textContent).toBe('At most 1,000 objects')
  })

  test('one under the limit, one more can be made', () => {
    const s = full()
    const v = showScene({ ...s, items: s.items.slice(1) })
    v.cv.setTool('rect')
    click(v.cv, -500, -500)
    expect(v.scene().items).toHaveLength(MAX_ITEMS)
  })

  test('the page can still show more (the drawing and uploads have no limit)', () => {
    const s = full()
    const v = showScene(s)
    v.set({ ...s, items: [...s.items, picture('extra', { x: -2000 })] })
    expect(elOf(v.cv, 'extra')).not.toBeNull()
  })
})

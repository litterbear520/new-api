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

import { addFrame, image, imagesIn, updateImage } from '../lib/canvas-model'
import { settleScene } from '../lib/scene/settle'
import type { GroupItem, LineItem, ShapeItem, TextItem } from '../types'
import {
  cleanUp,
  drag,
  drawnBox,
  elOf,
  frameItem,
  nextFrame,
  picture,
  pointer,
  scene,
  showScene,
  stackOrder,
} from './canvas-fixture'

/*
 * The canvas shows the scene it is given and keeps no copy of it: elements
 * are kept by id and touched only when their object is another reference,
 * and the user's changes come back as one edit on release.
 */

const note: TextItem = {
  id: 't1',
  kind: 'text',
  x: 5,
  y: -400,
  w: 100,
  h: 40,
  text: '备注',
  size: 32,
  color: '#000',
}
const box: ShapeItem = {
  id: 's1',
  kind: 'shape',
  x: 0,
  y: -900,
  w: 50,
  h: 50,
  color: '#f00',
}
const line: LineItem = {
  id: 'l1',
  kind: 'line',
  x: 0,
  y: -1200,
  w: 300,
  h: 2,
  color: '#000',
}
const group: GroupItem = { id: 'grp', kind: 'group', x: 0, y: 0, w: 1, h: 1 }

/** Frame f1 at 0, 0 with a, b, c (800 × 800) in a row, and a free picture. */
const sample = () =>
  scene([
    frameItem('f1'),
    picture('a', { frameId: 'f1' }),
    picture('b', { frameId: 'f1' }),
    picture('c', { frameId: 'f1' }),
    picture('free', {
      x: 0,
      y: 2000,
      w: 600,
      h: 300,
      natural: { w: 1200, h: 600 },
      sized: true,
    }),
  ])

const ids = (list: readonly { id: string }[]) => list.map((it) => it.id)
const rest = (ms = 30) => new Promise((r) => setTimeout(r, ms))
/** Timers chained in the canvas (170 + 250 ms); a busy machine is slower. */
const WAIT = { timeout: 3000 }

beforeEach(() => {
  // jsdom never decodes images.
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

describe('showing a scene', () => {
  test('frames and pictures are drawn at their boxes, in stacking order', () => {
    const s = sample()
    const { cv } = showScene(s)
    for (const it of s.items) {
      expect(drawnBox(cv, it.id), it.id).toEqual({
        x: it.x,
        y: it.y,
        w: it.w,
        h: it.h,
      })
    }
    expect(stackOrder(cv)).toEqual(['a', 'b', 'c', 'free'])
    expect(cv.el.querySelector('[data-cv-title="f1"]')?.textContent).toBe('f1')
  })

  test('text, shapes, lines and groups show with the pictures, in stacking order', () => {
    const s = scene([
      note,
      box,
      line,
      group,
      picture('in-group', { frameId: 'grp', x: 300, y: 300 }),
      ...sample().items,
    ])
    const { cv } = showScene(s)
    for (const id of ['t1', 's1', 'l1', 'grp']) {
      expect(elOf(cv, id)).not.toBeNull()
    }
    expect(stackOrder(cv)).toEqual(['in-group', 'a', 'b', 'c', 'free'])
    // One layer with the frames, in the scene's order.
    const layer = [...cv.el.querySelectorAll<HTMLElement>('.bd-cv-nodes > *')]
    expect(layer.map((el) => el.dataset.cvId ?? el.dataset.cvGroup)).toEqual([
      't1',
      's1',
      'l1',
      'grp',
      'in-group',
      'f1',
      'a',
      'b',
      'c',
      'free',
    ])
    // A picture in a group shows where the scene puts it.
    expect(drawnBox(cv, 'in-group')).toMatchObject({ x: 300, y: 300 })
  })

  test('more than 1000 objects all show', () => {
    const many = Array.from({ length: 1200 }, (_, i) =>
      picture(`p${i}`, { x: (i % 40) * 900, y: Math.floor(i / 40) * 900 })
    )
    const { cv } = showScene(scene(many))
    expect(cv.el.querySelectorAll('.bd-cv-node')).toHaveLength(1200)
  })
})

describe('updates by reference', () => {
  test('the same scene again leaves the elements alone; one changed picture changes only its element', () => {
    const s = scene([
      picture('a', { x: 0, y: 0 }),
      picture('b', { x: 1000, y: 0 }),
      picture('c', { x: 2000, y: 0 }),
    ])
    const { cv, set } = showScene(s)
    // The pictures' layer (the world layer itself glides when things move).
    const world = cv.el.querySelector('.bd-cv-nodes')
    if (!world) throw new Error('no pictures layer')
    const seen = new MutationObserver(() => {})
    seen.observe(world, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    })
    expect(set(s)).toEqual([])
    set({ ...s })
    expect(seen.takeRecords()).toEqual([])

    const elements = ['a', 'b', 'c'].map((id) => elOf(cv, id))
    set(updateImage(s, 'b', (it) => ({ ...it, x: 1100, label: 'bee' })))
    const touched = seen.takeRecords().map((r) => r.target)
    expect(touched.length).toBeGreaterThan(0)
    const b = elOf(cv, 'b')
    expect(touched.every((t) => b?.contains(t))).toBe(true)
    expect(['a', 'b', 'c'].map((id) => elOf(cv, id))).toEqual(elements)
    expect(drawnBox(cv, 'b')).toMatchObject({ x: 1100 })
    seen.disconnect()
  })

  test('a waiting picture keeps its element when it is drawn (the dots develop into it)', async () => {
    const waiting = picture('a', { status: 'pending', img: undefined })
    const { cv, set, files } = showScene(scene([waiting]))
    const el = elOf(cv, 'a')
    expect(el?.dataset.status).toBe('pending')
    files.set('img-a:full', 'blob:img-a')
    set(
      scene([
        { ...waiting, status: 'ready', img: { id: 'img-a', w: 800, h: 800 } },
      ])
    )
    expect(elOf(cv, 'a')).toBe(el)
    await vi.waitFor(() => expect(el?.dataset.status).toBe('ready'))
    expect(el?.querySelector('img')?.getAttribute('src')).toBe('blob:img-a')
  })

  test('objects that leave the scene leave the canvas and the selection', () => {
    const s = sample()
    const { cv, set } = showScene(s)
    cv.select(['a', 'b'])
    set(scene(s.items.filter((it) => it.id !== 'a')))
    expect(elOf(cv, 'a')).toBeNull()
    expect(cv.getSelection()).toEqual(['b'])
  })

  test('a new stacking order moves the elements', () => {
    const s = scene([
      picture('a'),
      picture('b', { x: 900 }),
      picture('c', { x: 1800 }),
    ])
    const { cv, set } = showScene(s)
    const [a, b, c] = s.items
    set({ ...s, items: [c, a, b] })
    expect(stackOrder(cv)).toEqual(['c', 'a', 'b'])
  })
})

describe('gestures change only what is drawn until release', () => {
  test('dragging a free picture: nothing is written until release, then one settled edit', async () => {
    const { cv, edits, scene: now } = showScene(sample())
    const before = now()
    const el = elOf(cv, 'free')
    if (!el) throw new Error('no picture')
    drag(cv, el, [100, 2100], [400, 2400], false)
    await nextFrame()
    expect(edits).toHaveLength(0)
    expect(now()).toBe(before)
    expect(drawnBox(cv, 'free')).toMatchObject({ x: 300, y: 2300 })
    pointer(cv.el, 'pointerup', 400, 2400)
    expect(edits).toHaveLength(1)
    expect(image(now(), 'free')).toMatchObject({ x: 300, y: 2300 })
    expect(image(now(), 'free')?.frameId).toBeUndefined()
    // Settled: settling again changes nothing.
    expect(settleScene(now())).toBe(now())
  })

  test('every edit comes settled: frame drag, resize, delete', () => {
    const { cv, edits, scene: now } = showScene(sample())
    const title = cv.el.querySelector('[data-cv-title="f1"]')
    if (!title) throw new Error('no title')
    drag(cv, title, [10, -20], [510, 280])
    cv.select(['b'])
    const handle = cv.el.querySelector('[data-cv-handle="se"]')
    if (!handle) throw new Error('no handle')
    drag(cv, handle, [500 + 1672, 1140], [500 + 1272, 740])
    cv.el.focus()
    cv.el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })
    )
    expect(edits).toHaveLength(3)
    let s = sample()
    for (const e of edits) {
      s = e(s)
      expect(settleScene(s)).toBe(s)
    }
    expect(s).toEqual(now())
    expect(image(now(), 'b')).toBeUndefined()
  })

  test('a new scene during a drag shows, the drag goes on, and the edit on release keeps both', () => {
    const s = scene([
      picture('a', { x: 0, y: 0 }),
      picture('b', { x: 2000, y: 0, status: 'pending', img: undefined }),
    ])
    const { cv, set, scene: now, files } = showScene(s)
    const el = elOf(cv, 'a')
    if (!el) throw new Error('no picture')
    drag(cv, el, [100, 100], [300, 500], false)
    files.set('img-b:full', 'blob:img-b')
    set(
      updateImage(now(), 'b', (it) => ({
        ...it,
        status: 'ready',
        img: { id: 'img-b', w: 800, h: 800 },
      }))
    )
    expect(drawnBox(cv, 'a')).toMatchObject({ x: 200, y: 400 })
    pointer(cv.el, 'pointermove', 400, 600)
    pointer(cv.el, 'pointerup', 400, 600)
    expect(image(now(), 'a')).toMatchObject({ x: 300, y: 500 })
    expect(image(now(), 'b')?.status).toBe('ready')
  })

  test('a new scene during a drag in a frame: the others keep making room, and the drop keeps the new scene', async () => {
    const { cv, set, scene: now } = showScene(sample())
    const c = elOf(cv, 'c')
    if (!c) throw new Error('no picture')
    drag(cv, c, [2104, 440], [300, 440], false)
    await nextFrame()
    expect(drawnBox(cv, 'a')).toMatchObject({ x: 40 + 832 })
    set(updateImage(now(), 'a', (it) => ({ ...it, label: 'first' })))
    expect(drawnBox(cv, 'a')).toMatchObject({ x: 40 + 832 })
    expect(drawnBox(cv, 'c')).toMatchObject({ x: 1704 - 1804 })
    pointer(cv.el, 'pointerup', 300, 440)
    expect(ids(imagesIn(now(), 'f1'))).toEqual(['c', 'a', 'b'])
    expect(image(now(), 'a')?.label).toBe('first')
  })

  test('in a frame the others make room; the drop puts it at that place in the frame', async () => {
    const { cv, edits, scene: now } = showScene(sample())
    const c = elOf(cv, 'c')
    if (!c) throw new Error('no picture')
    // c (at x 1704) to the far left of the frame.
    drag(cv, c, [2104, 440], [300, 440], false)
    await nextFrame()
    expect(edits).toHaveLength(0)
    expect(drawnBox(cv, 'a')).toMatchObject({ x: 40 + 832 })
    // A dashed box where it will land.
    const ghost = cv.el.querySelector<HTMLElement>('.bd-cv-ghost')
    expect(ghost?.style.display).toBe('')
    expect(ghost?.style.transform).toMatch(/translate3d\(40px, ?40px/)
    pointer(cv.el, 'pointerup', 300, 440)
    expect(ids(imagesIn(now(), 'f1'))).toEqual(['c', 'a', 'b'])
    expect(image(now(), 'c')).toMatchObject({ x: 40, y: 40 })
    // The pictures keep their places in the stacking order.
    expect(ids(now().items)).toEqual(['f1', 'c', 'a', 'b', 'free'])
  })

  test('dragged out of its frame a picture stays where it was dropped and the frame closes up', () => {
    const { cv, scene: now } = showScene(sample())
    const b = elOf(cv, 'b')
    if (!b) throw new Error('no picture')
    drag(cv, b, [1272, 440], [1272, 3440])
    expect(image(now(), 'b')).toMatchObject({ x: 872, y: 3040 })
    expect(image(now(), 'b')?.frameId).toBeUndefined()
    expect(ids(imagesIn(now(), 'f1'))).toEqual(['a', 'c'])
    expect(image(now(), 'c')).toMatchObject({ x: 872, y: 40 })
  })

  test('several selected pictures move together', () => {
    const s = scene([
      picture('a', { x: 0, y: 0 }),
      picture('b', { x: 1000, y: 0 }),
    ])
    const { cv, scene: now } = showScene(s)
    const a = elOf(cv, 'a')
    const b = elOf(cv, 'b')
    if (!a || !b) throw new Error('no pictures')
    pointer(a, 'pointerdown', 100, 100)
    pointer(cv.el, 'pointerup', 100, 100)
    pointer(b, 'pointerdown', 1100, 100, { shiftKey: true })
    pointer(cv.el, 'pointerup', 1100, 100, { shiftKey: true })
    expect(cv.getSelection().sort()).toEqual(['a', 'b'])
    drag(cv, b, [1100, 100], [1100, 1100])
    expect(image(now(), 'a')).toMatchObject({ x: 0, y: 1000 })
    expect(image(now(), 'b')).toMatchObject({ x: 1000, y: 1000 })
  })

  test('dragging a frame by its title moves it with its pictures', async () => {
    const { cv, edits, scene: now } = showScene(sample())
    const title = cv.el.querySelector('[data-cv-title="f1"]')
    if (!title) throw new Error('no title')
    drag(cv, title, [10, -20], [510, 280], false)
    await nextFrame()
    expect(edits).toHaveLength(0)
    expect(drawnBox(cv, 'f1')).toMatchObject({ x: 500, y: 300 })
    expect(drawnBox(cv, 'a')).toMatchObject({ x: 540, y: 340 })
    pointer(cv.el, 'pointerup', 510, 280)
    expect(now().items.find((it) => it.id === 'f1')).toMatchObject({
      x: 500,
      y: 300,
    })
    expect(image(now(), 'c')).toMatchObject({ x: 500 + 1704, y: 340 })
  })

  test('resizing from a corner keeps the shape; the picture keeps the width it was given and its frame lays out again', async () => {
    const { cv, edits, scene: now } = showScene(sample())
    cv.select(['a'])
    const handle = cv.el.querySelector('[data-cv-handle="se"]')
    if (!handle) throw new Error('no handle')
    drag(cv, handle, [840, 840], [440, 440], false)
    await nextFrame()
    expect(edits).toHaveLength(0)
    expect(drawnBox(cv, 'a')).toMatchObject({ w: 400, h: 400 })
    pointer(cv.el, 'pointerup', 440, 440)
    expect(image(now(), 'a')).toMatchObject({ sized: true, w: 400, h: 400 })
    expect(image(now(), 'b')).toMatchObject({ x: 40 + 400 + 32 })
  })
})

describe('only looking (read-only)', () => {
  function looking() {
    const onAction = vi.fn()
    const shown = showScene(
      scene([
        ...sample().items,
        picture('bad', { x: 3000, y: 2000, status: 'failed', img: undefined }),
      ]),
      { readOnly: true, onAction }
    )
    return { ...shown, onAction }
  }
  const acted = (spy: ReturnType<typeof vi.fn>) =>
    spy.mock.calls.map(([id]) => id as string)

  test('drags pan the view instead; frames, corners and the marquee change nothing', () => {
    const { cv, edits } = looking()
    const free = elOf(cv, 'free')
    const title = cv.el.querySelector('[data-cv-title="f1"]')
    if (!free || !title) throw new Error('missing')
    drag(cv, free, [100, 2100], [400, 2400])
    expect(cv.getCamera()).toMatchObject({ x: 300, y: 300 })
    drag(cv, title, [310, 280], [800, 800])
    cv.select(['free'])
    const handle = cv.el.querySelector('[data-cv-handle="se"]')
    if (!handle) throw new Error('no handle')
    drag(cv, handle, [100, 100], [700, 700])
    drag(cv, cv.el, [5000, 5000], [6000, 6000])
    expect(edits).toEqual([])
    expect(drawnBox(cv, 'free')).toMatchObject({ x: 0, y: 2000, w: 600 })
  })

  test('a tap selects a picture to look at; the toolbar keeps only what leaves the canvas as it is', async () => {
    const { cv } = looking()
    const a = elOf(cv, 'a')
    if (!a) throw new Error('no picture')
    pointer(a, 'pointerdown', 100, 100)
    pointer(cv.el, 'pointerup', 100, 100)
    expect(cv.getSelection()).toEqual(['a'])
    await new Promise((r) => setTimeout(r, 400))
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
    const acts = [
      ...cv.el.querySelectorAll<HTMLElement>('.bd-cv-tb [data-act]'),
    ].map((b) => b.dataset.act)
    expect(acts).toContain('download')
    expect(acts).toContain('edit')
    expect(acts).toContain('mark')
  })

  test('delete, rename, upload and dropped or pasted files do nothing; 圈选 and 重试 still work', () => {
    const { cv, edits, onAction } = looking()
    cv.el.focus()
    cv.select(['a'])
    cv.el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })
    )
    const title = cv.el.querySelector('[data-cv-title="f1"]')
    title?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(cv.el.querySelector('[contenteditable]')).toBeNull()
    cv.el.querySelector<HTMLElement>('[data-cv-retry]')?.click()
    const upload = cv.el.querySelector<HTMLButtonElement>('[data-ui="upload"]')
    expect(upload?.hidden).toBe(true)
    upload?.click()
    const file = new File(['x'], 'x.png', { type: 'image/png' })
    const dt = { types: ['Files'], files: [file] }
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: dt })
    cv.el.dispatchEvent(drop)
    expect(drop.defaultPrevented).toBe(false)
    const paste = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', { value: { files: [file] } })
    window.dispatchEvent(paste)
    expect(
      acted(onAction).filter((id) =>
        ['delete', 'rename', 'upload', 'drop-files'].includes(id)
      )
    ).toEqual([])
    expect(acted(onAction)).toContain('retry')
    expect(edits).toEqual([])
    cv.el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'm', bubbles: true })
    )
    expect(cv.getTool()).toBe('mark')
  })

  test('圈选 draws on a picture while only looking, and the picture stays where it is', () => {
    const { cv, edits } = looking()
    cv.select(['free'])
    cv.setTool('mark')
    const free = elOf(cv, 'free')
    if (!free) throw new Error('no picture')
    const camera = cv.getCamera()
    drag(cv, free, [100, 2100], [300, 2300])
    expect(free.querySelector('svg path')).not.toBeNull()
    expect(cv.getCamera()).toEqual(camera)
    expect(drawnBox(cv, 'free')).toMatchObject({ x: 0, y: 2000 })
    expect(edits).toEqual([])
  })

  test('the right-click menu offers no delete', () => {
    const { cv } = looking()
    const a = elOf(cv, 'a')
    a?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    )
    const items = [
      ...cv.el.querySelectorAll('.bd-cv-menu [role="menuitem"]'),
    ].map((b) => b.textContent)
    expect(items.length).toBeGreaterThan(0)
    expect(items.some((t) => t?.includes('Delete'))).toBe(false)
  })

  test('turned off again, the canvas can be changed', () => {
    const { cv, edits } = looking()
    cv.setReadOnly(false)
    const free = elOf(cv, 'free')
    if (!free) throw new Error('no picture')
    drag(cv, free, [100, 2100], [400, 2400])
    expect(edits).toHaveLength(1)
  })
})

describe('picture files', () => {
  test('a finished picture waits until a file of it is read, then shows', async () => {
    let arrive: (url: string) => void = () => {}
    const { cv } = showScene(scene([picture('a')]), {
      files: new Map(),
      loadFile: (_it, size) =>
        size === 'thumb'
          ? new Promise<string | null>((r) => {
              arrive = r
            })
          : Promise.resolve(null),
    })
    const el = elOf(cv, 'a')
    expect(el?.dataset.status).toBe('pending')
    arrive('blob:thumb-a')
    await vi.waitFor(() => expect(el?.dataset.status).toBe('ready'))
    expect(el?.querySelector('img')?.getAttribute('src')).toBe('blob:thumb-a')
  })

  test('the small copy shows at once; the full picture is read only once it is shown big', async () => {
    const asked: string[] = []
    // Where the view is once it zooms to 100% about its centre.
    const big = picture('a', {
      x: 4500,
      y: 2700,
      natural: { w: 2048, h: 2048 },
      w: 1200,
      h: 1200,
    })
    const { cv } = showScene(scene([big]), {
      camera: { x: 0, y: 0, s: 0.1 },
      files: new Map(),
      loadFile: async (it, size) => {
        asked.push(size)
        return `blob:${it.id}-${size}`
      },
    })
    vi.stubGlobal('devicePixelRatio', 1)
    const src = () => elOf(cv, 'a')?.querySelector('img')?.getAttribute('src')
    await vi.waitFor(() => expect(src()).toBe('blob:a-thumb'))
    // Small on screen: the full picture is not read.
    await rest(250)
    expect(asked).toEqual(['thumb'])
    cv.zoomTo(1, { animate: false })
    await vi.waitFor(() => expect(src()).toBe('blob:a-full'), WAIT)
    expect(asked).toEqual(['thumb', 'full'])
    vi.unstubAllGlobals()
  })

  test('no file stored: it keeps waiting and is not asked for again', async () => {
    const asked: string[] = []
    const {
      cv,
      set,
      scene: now,
    } = showScene(scene([picture('a'), picture('b', { x: 900 })]), {
      files: new Map(),
      loadFile: async (it, size) => {
        asked.push(`${it.id}:${size}`)
        return null
      },
    })
    await vi.waitFor(() => expect(asked).toHaveLength(4))
    set(updateImage(now(), 'a', (it) => ({ ...it, label: 'renamed' })))
    await rest(100)
    expect(asked).toEqual(['a:thumb', 'b:thumb', 'a:full', 'b:full'])
    expect(elOf(cv, 'a')?.dataset.status).toBe('pending')
  })
})

describe('the full picture is read when it is needed', () => {
  /** Two finished pictures with only their small copies in memory. */
  function smallOnly() {
    const asked: string[] = []
    const onAction = vi.fn()
    const shown = showScene(scene([picture('a'), picture('b', { x: 900 })]), {
      files: new Map([
        ['img-a:thumb', 'blob:a-thumb'],
        ['img-b:thumb', 'blob:b-thumb'],
      ]),
      loadFile: async (it, size) => {
        asked.push(`${it.id}:${size}`)
        return `blob:${it.id}-${size}`
      },
      onAction,
    })
    return { ...shown, asked, onAction }
  }

  test('对比 opens once both full pictures are read', async () => {
    const { cv, asked } = smallOnly()
    expect(cv.compare('a', 'b')).toBe(true)
    await vi.waitFor(() =>
      expect(cv.el.querySelector('.bd-cv-cmp-a')?.getAttribute('src')).toBe(
        'blob:a-full'
      )
    )
    expect(cv.el.querySelector('.bd-cv-cmp-b')?.getAttribute('src')).toBe(
      'blob:b-full'
    )
    expect(asked.sort()).toEqual(['a:full', 'b:full'])
  })

  test('对比 with a picture still drawing is refused', () => {
    const { cv } = showScene(
      scene([picture('a'), picture('b', { status: 'pending', img: undefined })])
    )
    expect(cv.compare('a', 'b')).toBe(false)
  })

  test('完成圈选 draws the marks on the full picture and hands them to the page', async () => {
    const { cv, asked, onAction } = smallOnly()
    cv.select('a')
    cv.setTool('mark')
    const a = elOf(cv, 'a')
    if (!a) throw new Error('no picture')
    pointer(a, 'pointerdown', 100, 100)
    for (const [x, y] of [
      [400, 100],
      [400, 400],
      [100, 400],
      [110, 110],
    ]) {
      pointer(cv.el, 'pointermove', x, y)
    }
    pointer(cv.el, 'pointerup', 110, 110)
    cv.el.querySelector<HTMLElement>('[data-pn="done"]')?.click()
    await vi.waitFor(() =>
      expect(onAction).toHaveBeenCalledWith(
        'mark-done',
        expect.objectContaining({
          image: expect.objectContaining({ id: 'a' }),
          marks: [expect.objectContaining({ n: 1, closed: true })],
        })
      )
    )
    expect(asked).toContain('a:full')
    expect(cv.getTool()).toBe('select')
  })
})

describe('new frames from the page', () => {
  test('the camera follows a new frame', async () => {
    const { cv, set, scene: now } = showScene(sample(), { autoFocus: true })
    set(
      addFrame(now(), { id: 'f2', title: 'two' }, [
        {
          id: 'n1',
          status: 'pending',
          natural: { w: 800, h: 800 },
          label: 'n1',
          meta: {},
        },
      ])
    )
    const f2 = now().items.find((it) => it.id === 'f2')
    if (!f2) throw new Error('no frame')
    // Its middle comes to the middle of the free area (FIT in geometry.ts).
    await vi.waitFor(() => {
      const cam = cv.getCamera()
      expect(cam.y + (f2.y + f2.h / 2) * cam.s).toBeCloseTo(
        96 + (600 - 192) / 2
      )
    })
  })
})

describe('what belongs to the view', () => {
  test('the camera is reported once it rests: where it is, or null while it only fits', async () => {
    const onCamera = vi.fn()
    const { cv } = showScene(sample(), { onCamera, camera: null })
    cv.el.dispatchEvent(
      new WheelEvent('wheel', {
        deltaX: 50,
        deltaY: 30,
        bubbles: true,
        cancelable: true,
      })
    )
    await vi.waitFor(
      () => expect(onCamera).toHaveBeenLastCalledWith(cv.getCamera()),
      WAIT
    )
    cv.fit()
    await vi.waitFor(
      () => expect(onCamera).toHaveBeenLastCalledWith(null),
      WAIT
    )
  })

  test('圈选 marks wait in the mark store: another canvas on the same store shows them', () => {
    const drafts = new Map<string, import('../lib/canvas/types').MarkState[]>()
    const store = {
      get: (id: string) => drafts.get(id),
      set: (id: string, m: import('../lib/canvas/types').MarkState[]) =>
        drafts.set(id, m),
    }
    const s = scene([picture('a', { x: 0, y: 0, w: 800, h: 800 })])
    const first = showScene(s)
    first.cv.reset(s, { x: 0, y: 0, s: 1 }, store)
    first.cv.select('a')
    first.cv.setTool('mark')
    const a = elOf(first.cv, 'a')
    if (!a) throw new Error('no picture')
    pointer(a, 'pointerdown', 100, 100)
    for (const [x, y] of [
      [300, 100],
      [300, 300],
      [100, 300],
      [110, 110],
    ]) {
      pointer(first.cv.el, 'pointermove', x, y)
    }
    pointer(first.cv.el, 'pointerup', 110, 110)
    expect(drafts.get('a')).toHaveLength(1)
    expect(first.edits).toEqual([])
    const second = showScene(s)
    second.cv.reset(s, { x: 0, y: 0, s: 1 }, store)
    expect(elOf(second.cv, 'a')?.querySelectorAll('.bd-cv-mk')).toHaveLength(1)
  })

  test('圈选 on a turned picture lands on the picture where it was drawn, and turns with it', () => {
    const drafts = new Map<string, import('../lib/canvas/types').MarkState[]>()
    const store = {
      get: (id: string) => drafts.get(id),
      set: (id: string, m: import('../lib/canvas/types').MarkState[]) =>
        drafts.set(id, m),
    }
    // Turned a quarter clockwise about its centre (200, 200).
    const s = scene([
      picture('p', { w: 400, h: 400, sized: true, rotation: 90 }),
    ])
    const v = showScene(s)
    v.cv.reset(s, { x: 0, y: 0, s: 1 }, store)
    v.cv.select('p')
    v.cv.setTool('mark')
    const p = elOf(v.cv, 'p')
    if (!p) throw new Error('no picture')
    // The screen's top-left quarter is the picture's bottom-left one.
    pointer(p, 'pointerdown', 100, 100)
    for (const x of [110, 120, 130, 140]) pointer(v.cv.el, 'pointermove', x, x)
    pointer(v.cv.el, 'pointerup', 140, 140)
    const [u, w] = drafts.get('p')?.[0]?.pts[0] ?? []
    expect(u).toBeCloseTo(0.25)
    expect(w).toBeCloseTo(0.75)
    // The marks are drawn inside the turned picture.
    expect(p.style.transform).toContain('rotate(90deg)')
    expect(p.querySelectorAll('.bd-cv-mk')).toHaveLength(1)
  })
})

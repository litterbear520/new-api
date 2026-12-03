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
import type { TFunction } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'

import { canvasLabels } from '../components/canvas/canvas-labels'
import { image, images } from '../lib/canvas-model'
import type { CanvasApi } from '../lib/canvas/types'
import type { Pixels } from '../lib/layer-split'
import { drawLook } from '../lib/picture-raster'
import { MAX_ITEMS } from '../lib/scene/layout'
import { setHidden, setLocked } from '../lib/scene/ops'
import type { ImageItem, Item, Scene } from '../types'
import { cleanUp, picture, scene, shapeItem, showScene } from './canvas-fixture'
import { control, menuItems, showing } from './canvas-picture-bar.fixture'
import { canvas2d, pixelsFixture, raster } from './canvas-pixels-split.fixture'

/*
 * 拆分图层 is a picture tool's session while it works (B): whatever ends
 * it first (the picture deleted, changed, locked or hidden, only looking,
 * another project) stops it with nothing changed and nothing stored, and
 * 正在拆分图层… gives way to how it ended; it says it split only when the
 * edit took. The canvas asks the scene alone how many objects fit (C),
 * and a picture too big at its file's own pixels is not drawn at all (E).
 */

vi.mock('../lib/picture-raster', () => ({ drawLook: vi.fn() }))

const zhT = ((k: string, o?: Record<string, unknown>) =>
  ((zh.translation as Record<string, string>)[k] ?? k).replaceAll(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => String(o?.[name])
  )) as unknown as TFunction

const SPLITTING = '正在拆分图层…'
const CHANGED = '拆分途中图片或选择有变化，没有拆分'

let stored: Blob[] = []

beforeEach(() => {
  localStorage.clear()
  stored = []
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  canvas2d()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

function split(
  extra: Item[] = [],
  over: Partial<ImageItem> = {},
  opts: Parameters<typeof showScene>[1] = {},
  pixels: Pixels = pixelsFixture()
) {
  raster(pixels)
  return showScene(
    scene([
      ...extra,
      picture('a', { x: 200, y: 100, natural: { w: 800, h: 540 }, ...over }),
    ]),
    {
      camera: { x: 0, y: 0, s: 0.5 },
      labels: canvasLabels(zhT),
      storePicture: async (png) => {
        stored.push(png)
        const [w, h] = (await png.text()).split('x').map(Number)
        return { id: `stored-${stored.length}`, w, h }
      },
      ...opts,
    }
  )
}

const toastEl = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('.bd-cv-toast')
const toast = (cv: CanvasApi) =>
  toastEl(cv)?.classList.contains('is-on')
    ? (toastEl(cv)?.textContent ?? '')
    : ''

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 400 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function pressSplit(cv: CanvasApi) {
  await showing(cv, ['a'])
  control(cv, '更多图片工具').click()
  const item = [
    ...cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
  ].find((b) => b.querySelector('span')?.textContent === '拆分图层')
  if (!item) throw new Error(`no 拆分图层: ${menuItems(cv).join(', ')}`)
  item.click()
}

/** The picture's drawing waits until go(). */
function held() {
  const real = vi.mocked(drawLook).getMockImplementation()
  let go: () => void = () => {}
  vi.mocked(drawLook).mockImplementationOnce(
    (...args) =>
      new Promise((resolve) => {
        go = () => resolve(real?.(...args) as never)
      })
  )
  return {
    go: () => go(),
    drawing: () => vi.mocked(drawLook).mock.calls.length === 1,
  }
}

const layers = (s: Scene) => images(s).filter((it) => it.id !== 'a')

describe('something changes while it splits (B)', () => {
  test.each([
    [
      'only looking',
      (v: ReturnType<typeof split>) => v.cv.setReadOnly(true),
      '画布现在只能查看，没有拆分',
    ],
    [
      'the picture hidden',
      (v: ReturnType<typeof split>) => v.set(setHidden(v.scene(), ['a'], true)),
      CHANGED,
    ],
    [
      'the picture locked',
      (v: ReturnType<typeof split>) => v.set(setLocked(v.scene(), 'a', true)),
      CHANGED,
    ],
    [
      'the picture deleted',
      (v: ReturnType<typeof split>) => v.set(scene([])),
      CHANGED,
    ],
    [
      'the picture mirrored',
      (v: ReturnType<typeof split>) =>
        v.set(
          scene([{ ...(image(v.scene(), 'a') as ImageItem), flipX: true }])
        ),
      CHANGED,
    ],
  ])(
    '%s: nothing split, nothing stored, and the toast says so',
    async (_, change, why) => {
      const v = split()
      const h = held()
      await pressSplit(v.cv)
      await waitFor(h.drawing)
      expect(toast(v.cv)).toBe(SPLITTING)
      change(v)
      h.go()
      await waitFor(() => toast(v.cv) !== SPLITTING)
      await pause(30)
      expect(toast(v.cv)).toBe(why)
      expect(v.edits).toHaveLength(0)
      expect(stored).toHaveLength(0)
      expect(layers(v.scene())).toHaveLength(0)
    }
  )

  test('another project opens while it splits: 正在拆分图层… goes, nothing is said there', async () => {
    const v = split()
    const h = held()
    await pressSplit(v.cv)
    await waitFor(h.drawing)
    v.cv.reset(scene([picture('other', { x: 0, y: 0 })]), { x: 0, y: 0, s: 1 })
    h.go()
    await pause(100)
    expect(toast(v.cv)).toBe('')
    expect(v.edits).toHaveLength(0)
    expect(stored).toHaveLength(0)
  })

  test('the page finds the edit changed nothing: it does not say it split', async () => {
    const v = split([], {}, { onCommit: () => false })
    await pressSplit(v.cv)
    await waitFor(() => toast(v.cv) !== SPLITTING && toast(v.cv) !== '')
    expect(toast(v.cv)).toBe(CHANGED)
    expect(image(v.scene(), 'a')).toBeDefined()
  })

  test('pressed again while it splits: one split', async () => {
    const v = split()
    const h = held()
    await pressSplit(v.cv)
    await waitFor(h.drawing)
    await pressSplit(v.cv)
    h.go()
    await waitFor(() => v.edits.length === 1)
    await pause(30)
    expect(vi.mocked(drawLook).mock.calls).toHaveLength(1)
    expect(stored).toHaveLength(3)
    expect(toast(v.cv)).toBe('已拆成 3 个图层，可直接拖动')
  })
})

describe('a turned picture (A)', () => {
  test('drawn unturned to be split; its layers turned as it was', async () => {
    const v = split([], { rotation: 30 })
    await pressSplit(v.cv)
    await waitFor(() => v.edits.length === 1)
    expect(vi.mocked(drawLook).mock.calls[0][1]).toMatchObject({ rotation: 0 })
    const made = layers(v.scene())
    expect(made.map((it) => it.rotation)).toEqual([30, 30, 30])
    expect(made[0]).toMatchObject({ x: 200, y: 100 })
  })
})

describe('as many objects as the canvas takes (C)', () => {
  test('999 objects, two layers: 1000, it splits', async () => {
    const one: Pixels = {
      width: 40,
      height: 40,
      data: new Uint8ClampedArray(40 * 40 * 4).fill(255),
    }
    for (let y = 10; y < 30; y++) {
      for (let x = 10; x < 30; x++) one.data[4 * (y * 40 + x) + 1] = 0
    }
    const extra = Array.from({ length: MAX_ITEMS - 2 }, (_, i) =>
      shapeItem(`s${i}`, { x: 5000 + i * 10, y: 5000 })
    )
    const v = split(extra, {}, {}, one)
    await pressSplit(v.cv)
    await waitFor(() => v.edits.length === 1)
    expect(v.scene().items).toHaveLength(MAX_ITEMS)
    await waitFor(() => toast(v.cv) === '已拆成 2 个图层，可直接拖动')
  })
})

describe('too big at its own pixels (E)', () => {
  test('a picture over 2048 a side: not drawn, nothing stored, the toast says why', async () => {
    const v = split([], { natural: { w: 4096, h: 2048 } })
    await pressSplit(v.cv)
    await waitFor(() => toast(v.cv) === '图片太大，拆不了')
    expect(vi.mocked(drawLook)).not.toHaveBeenCalled()
    expect(v.edits).toHaveLength(0)
    expect(stored).toHaveLength(0)
  })

  test('cropped inside the limit: drawn at its own pixels, and split', async () => {
    const v = split([], {
      natural: { w: 4096, h: 2048 },
      crop: { x: 0, y: 0, w: 0.25, h: 0.5 },
    })
    await pressSplit(v.cv)
    await waitFor(() => v.edits.length === 1)
  })
})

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
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import type { TFunction } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'

import { canvasLabels } from '../components/canvas/canvas-labels'
import { image, images } from '../lib/canvas-model'
import type { CanvasApi } from '../lib/canvas/types'
import { type Pixels, SPLIT_LIMIT } from '../lib/layer-split'
import { type SplitPart, splitImage } from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { ImageItem, Scene } from '../types'
import {
  cleanUp,
  drag,
  frameItem,
  picture,
  pointer,
  scene,
  showScene,
} from './canvas-fixture'
import { control, menuItems, showing } from './canvas-picture-bar.fixture'
import { canvas2d, pixelsFixture, raster } from './canvas-pixels-split.fixture'

/*
 * 拆分图层 on the canvas (M-30, M-33): the picture as it looks is split
 * without a model; its layers are stored and take its place in one edit,
 * over its box, the top one selected. What cannot be split stays as it
 * is and a toast says why. The drawing of the picture is a fake here
 * (picture-raster); the pixels are the replica's fixture.
 */

vi.mock('../lib/picture-raster', () => ({ drawLook: vi.fn() }))

const zhT = ((k: string, o?: Record<string, unknown>) =>
  ((zh.translation as Record<string, string>)[k] ?? k).replaceAll(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => String(o?.[name])
  )) as unknown as TFunction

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
  vi.unstubAllGlobals()
})

/** Picture a: 800 × 540 at 200, 100, its pixels `pixels` once drawn. */
function split(
  pixels: Pixels = pixelsFixture(),
  over: Partial<ImageItem> = {},
  opts: Parameters<typeof showScene>[1] = {}
) {
  raster(pixels)
  const v = showScene(
    scene([
      picture('a', {
        x: 200,
        y: 100,
        natural: { w: 800, h: 540 },
        ...over,
      }),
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
  return v
}

const toast = (cv: CanvasApi) =>
  cv.el.querySelector('.bd-cv-toast')?.textContent ?? ''

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

async function pressSplit(cv: CanvasApi) {
  await showing(cv, ['a'])
  control(cv, '更多图片工具').click()
  const item = [
    ...cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
  ].find((b) => b.querySelector('span')?.textContent === '拆分图层')
  if (!item) throw new Error(`no 拆分图层: ${menuItems(cv).join(', ')}`)
  item.click()
}

const layers = (s: Scene) => images(s).filter((it) => it.id !== 'a')

describe('split (M-30)', () => {
  test('the picture gives way to 背景, 主体 1 and 主体 2 over its box, in one edit; each stored; the top one selected', async () => {
    const v = split()
    await pressSplit(v.cv)
    await waitFor(() => v.edits.length === 1)
    const { drawLook } = await import('../lib/picture-raster')
    // As it looks before it is turned, at the file's own pixels.
    expect(vi.mocked(drawLook).mock.calls[0][1]).toMatchObject({ rotation: 0 })
    expect(vi.mocked(drawLook).mock.calls[0][2]).toEqual(SPLIT_LIMIT)
    expect(image(v.scene(), 'a')).toBeUndefined()
    const made = layers(v.scene())
    expect(made.map((it) => it.label)).toEqual(['背景', '主体 1', '主体 2'])
    // The replica's fixture is 80 × 54: one picture pixel is 10 here.
    expect(
      made.map(({ x, y, w, h }) => [x, y, Math.round(w), Math.round(h)])
    ).toEqual([
      [200, 100, 800, 540],
      [280, 180, 170, 280],
      [640, 180, 220, 280],
    ])
    expect(made.map((it) => it.img?.id)).toEqual([
      'stored-1',
      'stored-2',
      'stored-3',
    ])
    expect(await Promise.all(stored.map((b) => b.text()))).toEqual([
      '80x54',
      '17x28',
      '22x28',
    ])
    expect(stored.every((b) => b.type === 'image/png')).toBe(true)
    expect(made.every((it) => it.sized && it.status === 'ready')).toBe(true)
    // The subjects are cut-outs, drawn with nothing behind their clear
    // pixels; 背景 keeps the picture's card, so stacked they look as it did.
    expect(made.map((it) => it.meta.cutout === true)).toEqual([
      false,
      true,
      true,
    ])
    expect(
      made.map((it) =>
        v.cv.el
          .querySelector(`.bd-cv-node[data-cv-id="${it.id}"]`)
          ?.classList.contains('is-cutout')
      )
    ).toEqual([false, true, true])
    expect(v.cv.getSelection()).toEqual([made[2].id])
    await waitFor(() => toast(v.cv) === '已拆成 3 个图层，可直接拖动')
  })

  test('a cut-out is drawn without the picture card’s backing, corners and shadow (CSS; jsdom draws nothing)', () => {
    const css = readFileSync(
      resolve(import.meta.dirname, '../css/canvas.css'),
      'utf8'
    )
    expect(css).toMatch(/\.bd-cv-node\.is-cutout \{\s*border-radius: 0;\s*\}/)
    expect(css).toMatch(
      /\.bd-cv-node\.is-cutout > \.bd-cv-media\.is-ready,\s*\.bd-cv-node\.is-cutout\.is-drag > \.bd-cv-media \{\s*background: none;\s*box-shadow: none;\s*\}/
    )
  })

  test('a clear picture split again (a merged one): 背景 stays clear too, no card behind it', async () => {
    const v = split(pixelsFixture(), { meta: { cutout: true } })
    await pressSplit(v.cv)
    await waitFor(() => v.edits.length === 1)
    const made = layers(v.scene())
    expect(made.map((it) => it.meta.cutout === true)).toEqual([
      true,
      true,
      true,
    ])
    expect(
      made.map((it) =>
        v.cv.el
          .querySelector(`.bd-cv-node[data-cv-id="${it.id}"]`)
          ?.classList.contains('is-cutout')
      )
    ).toEqual([true, true, true])
  })

  test('a turned picture: the layers turned as it is, over the box it shows in', async () => {
    const v = split(pixelsFixture(), { rotation: 90 })
    await pressSplit(v.cv)
    await waitFor(() => v.edits.length === 1)
    // Split unturned, each layer turned about the picture's middle (600, 370).
    const [back, one] = layers(v.scene())
    expect(back).toMatchObject({ x: 200, y: 100, rotation: 90 })
    expect([Math.round(back.w), Math.round(back.h)]).toEqual([800, 540])
    // 主体 1's middle (365, 320) in the unturned box, turned a quarter.
    expect(one.rotation).toBe(90)
    expect(
      [one.x + one.w / 2, one.y + one.h / 2].map((v) => Math.round(v))
    ).toEqual([650, 135])
  })
})

describe('kept as it is, and why (M-33)', () => {
  const plain = (w: number, h: number): Pixels => ({
    width: w,
    height: h,
    data: new Uint8ClampedArray(w * h * 4).fill(255),
  })
  const striped = (): Pixels => {
    const p = plain(60, 40)
    for (let i = 0; i < p.data.length; i += 4) p.data[i] = ((i / 4) % 60) * 4
    return p
  }

  test.each([
    [
      'not one plain colour',
      striped(),
      '背景不是纯色，可以先用「去背景」再拆分图层',
    ],
    ['nothing to split off', plain(60, 40), '没有可以分开的主体'],
    ['too big', plain(2049, 10), '图片太大，拆不了'],
  ])(
    '%s: the picture stays, nothing stored, a toast says why',
    async (_, pixels, why) => {
      const v = split(pixels)
      await pressSplit(v.cv)
      await waitFor(() => toast(v.cv) === why)
      expect(v.edits).toHaveLength(0)
      expect(stored).toHaveLength(0)
      expect(image(v.scene(), 'a')).toBeDefined()
    }
  )

  test('changed while it was split (cropped in another tab): it stays as it is', async () => {
    const v = split()
    const { drawLook } = await import('../lib/picture-raster')
    const real = vi.mocked(drawLook).getMockImplementation()
    let go: () => void = () => {}
    vi.mocked(drawLook).mockImplementationOnce(
      (...args) =>
        new Promise((resolve) => {
          go = () => resolve(real?.(...args) as never)
        })
    )
    await pressSplit(v.cv)
    await waitFor(() => vi.mocked(drawLook).mock.calls.length === 1)
    const a = image(v.scene(), 'a') as ImageItem
    v.set(
      scene([{ ...a, crop: { x: 0, y: 0, w: 0.5, h: 1 }, w: 400, sized: true }])
    )
    go()
    await waitFor(() => toast(v.cv) === '拆分途中图片或选择有变化，没有拆分')
    expect(v.edits).toHaveLength(0)
    expect(image(v.scene(), 'a')?.crop).toBeDefined()
  })
})

describe('where it is offered', () => {
  test('not on narrow cards, where layers could not be moved apart', async () => {
    const v = split(
      pixelsFixture(),
      {},
      { readOnly: 'pictures', size: [390, 700] }
    )
    await showing(v.cv, ['a'])
    control(v.cv, '更多图片工具').click()
    expect(menuItems(v.cv).join()).not.toContain('拆分图层')
  })

  test('off when the page stores nothing; off on a locked picture', async () => {
    const v = split(pixelsFixture(), {}, { storePicture: undefined })
    await showing(v.cv, ['a'])
    control(v.cv, '更多图片工具').click()
    expect(menuItems(v.cv)).toContain('拆分图层 (off)')
    cleanUp()
    const w = split(pixelsFixture(), { locked: true })
    await showing(w.cv, ['a'])
    control(w.cv, '更多图片工具').click()
    expect(menuItems(w.cv)).toContain('拆分图层 (off)')
  })
})

describe('layers moved apart in a set (an auto frame)', () => {
  /** p1, a and p2 in set f, a split into 背景 and 主体 1. */
  function layered(rotation?: number) {
    const pic = (id: string) =>
      picture(id, {
        frameId: 'f',
        natural: { w: 400, h: 300 },
        w: 400,
        ...(rotation && id === 'a' ? { rotation } : {}),
      })
    const s = scene([frameItem('f'), pic('p1'), pic('a'), pic('p2')])
    const parts: SplitPart[] = [
      {
        id: 'bg',
        label: '背景',
        img: { id: 'f-bg', w: 400, h: 300 },
        part: { x: 0, y: 0, w: 1, h: 1 },
        cutout: false,
      },
      {
        id: 's1',
        label: '主体 1',
        img: { id: 'f-s1', w: 100, h: 60 },
        part: { x: 0.1, y: 0.2, w: 0.25, h: 0.2 },
        cutout: true,
      },
    ]
    const a = image(s, 'a') as ImageItem
    return showScene(settleScene(splitImage(s, 'a', a, parts, 'g')))
  }
  const boxOf = (s: Scene, id: string) => {
    const it = s.items.find((x) => x.id === id)
    return it && [it.x, it.y, it.w, it.h]
  }
  const el = (cv: CanvasApi, id: string) => {
    const e = cv.el.querySelector(`.bd-cv-node[data-cv-id="${id}"]`)
    if (!e) throw new Error(`no ${id}`)
    return e
  }

  test.each([
    ['upright', undefined],
    ['turned', 30],
  ])(
    '%s: a click picks the layers, a second the subject; dragged, it follows the pointer and nothing else moves',
    (_, rotation) => {
      const v = layered(rotation)
      const was = v.scene()
      const s1 = image(was, 's1') as ImageItem
      const at: [number, number] = [s1.x + s1.w / 2, s1.y + s1.h / 2]
      for (const pick of [['g'], ['s1']]) {
        pointer(el(v.cv, 's1'), 'pointerdown', ...at)
        pointer(v.cv.el, 'pointerup', ...at)
        expect(v.cv.getSelection()).toEqual(pick)
      }
      drag(v.cv, el(v.cv, 's1'), at, [at[0] + 260, at[1] + 40])
      const now = v.scene()
      expect(image(now, 's1')?.x).toBeCloseTo(s1.x + 260, 6)
      expect(image(now, 's1')?.y).toBeCloseTo(s1.y + 40, 6)
      expect(image(now, 's1')?.frameId).toBe('g')
      for (const id of ['bg', 'p1', 'p2', 'f']) {
        expect(boxOf(now, id), id).toEqual(boxOf(was, id))
      }
    }
  )

  test('the background dragged: everything stays', () => {
    const v = layered()
    const bg = image(v.scene(), 'bg') as ImageItem
    v.cv.select(['bg'])
    const was = v.scene()
    drag(
      v.cv,
      el(v.cv, 'bg'),
      [bg.x + 380, bg.y + 280],
      [bg.x + 500, bg.y + 330]
    )
    expect(v.scene()).toBe(was)
  })
})

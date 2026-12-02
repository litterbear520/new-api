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
import { afterEach, describe, expect, test, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'

import { canvasLabels } from '../components/canvas/canvas-labels'
import { adjustPixels, automaticAdjustments } from '../lib/image-adjust'
import { drawLook, drawPicture } from '../lib/picture-raster'
import {
  ADJUST_GROUPS,
  adjustmentsOf,
  keptAdjustments,
  sameAdjustments,
} from '../lib/scene/adjustments'
import { isEdited, pictureLook, WHOLE } from '../lib/scene/look'
import { adjustImage, setLocked } from '../lib/scene/ops'
import type { AdjustKey, ImageItem } from '../types'
import { picture, scene } from './canvas-fixture'
import { colorAt, type FakeBitmap, fakeCanvas } from './canvas-pixels.fixture'

/*
 * 调色's settings and pixels (T-21 … T-28), ported from the replica's
 * tests/image-adjust.test.mjs: the sliders' order and ranges as measured
 * on the public client (evidence/studio/image-editing-controls.json, copied
 * below), each one changing the pixels, 自动, and what settings are kept.
 */

/**
 * The panel as measured: groups and sliders in Chinese, with their lowest
 * value (all go to 100). Two words are ours: 亮度 for the public client's
 * 光线 slider, 暗角 for its 晕影.
 */
const MEASURED: Array<[string, Array<[string, number]>]> = [
  [
    '光线',
    [
      ['亮度', -100],
      ['曝光', -100],
      ['对比度', -100],
      ['高光', -100],
      ['阴影', -100],
      ['白色', -100],
      ['黑色', -100],
    ],
  ],
  [
    '颜色',
    [
      ['自然饱和度', -100],
      ['饱和度', -100],
      ['色温', -100],
      ['色调', -100],
    ],
  ],
  [
    '细节',
    [
      ['锐化', 0],
      ['清晰度', 0],
      ['颗粒', 0],
    ],
  ],
  [
    '效果',
    [
      ['暗角', -100],
      ['柔光', 0],
      ['辉光', 0],
    ],
  ],
]

/** The replica's sample: 11 × 9 pixels of mixed colours, opaque. */
const sample = () => ({
  width: 11,
  height: 9,
  data: new Uint8ClampedArray(
    Array.from({ length: 11 * 9 * 4 }, (_, i) =>
      i % 4 === 3 ? 255 : (i * 37 + Math.floor(i / 11) * 13) % 251
    )
  ),
})

const alpha = (d: Uint8ClampedArray) => d.filter((_, i) => i % 4 === 3)

describe('the sliders (T-21 … T-24)', () => {
  test('groups, order and ranges as measured on the public client, in Chinese', () => {
    const chinese = zh.translation as Record<string, string>
    const t = ((k: string) => chinese[k] ?? k) as unknown as TFunction
    const L = canvasLabels(t)
    const shown = ADJUST_GROUPS.map(([group, sliders]) => [
      L.adjustGroups[group],
      sliders.map(([key, low]) => [L.adjustSliders[key], low]),
    ])
    expect(shown).toEqual(MEASURED)
  })

  test('each one changes the pixels (alpha stays); out of its range it is not kept', () => {
    const image = sample()
    for (const [, sliders] of ADJUST_GROUPS) {
      for (const [key, low] of sliders) {
        expect(adjustmentsOf({ [key]: low - 1 }), key).toBeUndefined()
        expect(adjustmentsOf({ [key]: 101 }), key).toBeUndefined()
        expect(adjustmentsOf({ [key]: 100 }), key).toEqual({ [key]: 100 })
        const adjusted = sample()
        adjustPixels(adjusted, { [key]: 85 })
        expect(adjusted.data, key).not.toEqual(image.data)
        expect(alpha(adjusted.data), key).toEqual(alpha(image.data))
      }
    }
  })

  test('no settings leave the pixels as they are', () => {
    const neutral = sample()
    adjustPixels(neutral, {})
    expect(neutral).toEqual(sample())
  })

  test('saturation -100 makes a colour grey; clear pixels stay clear', () => {
    const px = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([200, 40, 40, 255, 9, 9, 9, 0]),
    }
    adjustPixels(px, { saturation: -100 })
    const [r, g, b] = px.data
    expect(r).toBe(g)
    expect(g).toBe(b)
    expect(px.data.slice(4)).toEqual(new Uint8ClampedArray([9, 9, 9, 0]))
  })
})

describe('自动 (T-26)', () => {
  test('from the sample: settings that are kept as they are', () => {
    const found = automaticAdjustments(sample().data)
    expect(keptAdjustments(found)).toBe(true)
    expect(
      Object.keys(found).every((k) =>
        ['blacks', 'whites', 'vibrance'].includes(k)
      )
    ).toBe(true)
  })

  test('one mid grey: the most it gives for blacks and whites, some vibrance', () => {
    const grey = new Uint8ClampedArray(100 * 4).map((_, i) =>
      i % 4 === 3 ? 255 : 128
    )
    expect(automaticAdjustments(grey)).toEqual({
      blacks: 60,
      whites: 45,
      vibrance: 14,
    })
  })

  test('nothing to read (all clear): none', () => {
    expect(automaticAdjustments(new Uint8ClampedArray(4))).toEqual({})
  })
})

describe('the settings kept (T-28)', () => {
  test('sliders this build does not know, values out of range, not whole or 0 go; the rest stays', () => {
    expect(
      adjustmentsOf({
        light: 10,
        unexpected: 1,
        contrast: 500,
        sharpness: -5,
        grain: 2.5,
        glow: 0,
        tint: '20',
      })
    ).toEqual({ light: 10 })
    expect(adjustmentsOf({ unexpected: 1 })).toBeUndefined()
    expect(adjustmentsOf([1, 2])).toBeUndefined()
    expect(adjustmentsOf('x')).toBeUndefined()
    expect(keptAdjustments({ light: 10 })).toBe(true)
    expect(keptAdjustments({ light: 10, unexpected: 1 })).toBe(false)
  })

  test('a missing slider is 0', () => {
    expect(sameAdjustments({ light: 5 }, { light: 5, glow: undefined })).toBe(
      true
    )
    expect(sameAdjustments(undefined, {})).toBe(true)
    expect(sameAdjustments({ light: 5 }, { light: 6 })).toBe(false)
  })

  test('on the picture: kept as settings, none as no field; the same again changes nothing; locked stays', () => {
    const s = scene([picture('a')])
    const one = adjustImage(s, 'a', { exposure: 30, glow: 0 })
    const it = one.items[0] as ImageItem
    expect(it.adjustments).toEqual({ exposure: 30 })
    expect(adjustImage(one, 'a', { exposure: 30 })).toBe(one)
    const none = adjustImage(one, 'a', { exposure: 0 })
    expect('adjustments' in none.items[0]).toBe(false)
    const locked = setLocked(s, ['a'], true)
    expect(adjustImage(locked, 'a', { exposure: 30 })).toBe(locked)
  })

  test('an adjusted picture counts as changed: 下载 draws it', () => {
    const it = picture('a', { adjustments: { tint: 5 } })
    expect(pictureLook(it).adjustments).toEqual({ tint: 5 })
    expect(isEdited(pictureLook(it))).toBe(true)
    expect(isEdited(pictureLook(picture('b')))).toBe(false)
  })
})

describe('drawing the picture with its 调色 (picture-raster.ts)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** The picture's file, decoded: 4 × 2 of one red. */
  function source(): FakeBitmap {
    const bitmap = {
      width: 4,
      height: 2,
      fill: [200, 40, 40, 255],
      close: vi.fn(),
    }
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => bitmap)
    )
    return bitmap
  }

  test('the part is adjusted before it is mirrored and turned; without workers, here', async () => {
    const log = fakeCanvas()
    const bitmap = source()
    const look = {
      crop: WHOLE,
      adjustments: { saturation: -100 } as Partial<Record<AdjustKey, number>>,
      flipX: true,
      flipY: false,
      rotation: 0,
    }
    const out = await drawLook(new Blob(['file']), look)
    const [r, g, b] = colorAt(out)
    expect(r).toBe(g)
    expect(g).toBe(b)
    // The cut-out part, adjusted (put back), then the mirrored copy of it.
    expect(log.draws[0].src).toBe(bitmap)
    expect(log.puts[0].canvas).toBe(log.draws[1].src)
    expect(log.draws[1].canvas).toBe(out)
    expect(bitmap.close).toHaveBeenCalled()
  })

  test('with workers, the pixels go to one and come back adjusted; the worker ends', async () => {
    const log = fakeCanvas()
    source()
    const sent: Array<{ settings: unknown }> = []
    const ended: boolean[] = []
    vi.stubGlobal(
      'Worker',
      class {
        private fn: ((e: { data: unknown }) => void) | null = null
        addEventListener(type: string, fn: (e: { data: unknown }) => void) {
          if (type === 'message') this.fn = fn
        }
        postMessage(m: { pixels: ImageData; settings: unknown }) {
          sent.push({ settings: m.settings })
          const data = new Uint8ClampedArray(m.pixels.data).fill(7)
          const pixels = new ImageData(data, m.pixels.width, m.pixels.height)
          queueMicrotask(() => this.fn?.({ data: { pixels } }))
        }
        terminate() {
          ended.push(true)
        }
      }
    )
    // Loaded again now that the browser has workers.
    vi.resetModules()
    const { drawLook: fresh } = await import('../lib/picture-raster')
    const out = await fresh(new Blob(['file']), {
      crop: WHOLE,
      adjustments: { glow: 40 },
      flipX: false,
      flipY: false,
      rotation: 0,
    })
    expect(sent).toEqual([{ settings: { glow: 40 } }])
    expect(ended).toEqual([true])
    expect(colorAt(out)).toEqual([7, 7, 7, 7])
    expect(log.puts).toHaveLength(1)
  })

  test('下载 of an adjusted picture is a PNG of it', async () => {
    fakeCanvas()
    source()
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      function (this: HTMLCanvasElement, cb: BlobCallback, type?: string) {
        cb(new Blob([colorAt(this).join(',')], { type: type ?? '' }))
      }
    )
    const png = await drawPicture(new Blob(['file']), {
      crop: WHOLE,
      adjustments: { exposure: -100 },
      flipX: false,
      flipY: false,
      rotation: 0,
    })
    expect(png.type).toBe('image/png')
    const [r] = (await png.text()).split(',').map(Number)
    expect(r).toBeLessThan(200)
  })
})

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
import { describe, expect, test } from 'vitest'

import { type Pixels, type SplitLayer, splitPixels } from '../lib/layer-split'

/*
 * 拆分图层's pixels (M-30, M-33), the replica's tests/image-layers.test.mjs
 * and its layer fixture: a plain background and its subjects come apart,
 * and the layers laid back over each other give the picture again, pixel
 * for pixel; what is no plain picture, has too many parts or is too big
 * is refused.
 */

function blank(width: number, height: number, rgba = [255, 255, 255, 255]) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) data.set(rgba, 4 * i)
  return { width, height, data }
}

function paint(
  p: Pixels,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgba: number[]
) {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) p.data.set(rgba, 4 * (y * p.width + x))
  }
}

/** The replica's fixture: on white, a red-free and a blue-free block with a gap. */
function fixture(): Pixels {
  const p = blank(80, 54)
  for (let y = 8; y < 36; y++) {
    for (let x = 8; x < 66; x++) {
      if (x >= 25 && x < 44) continue
      const at = 4 * (y * p.width + x)
      p.data[at + (x < 25 ? 0 : 2)] = 0
      p.data[at + 1] = 0
    }
  }
  return p
}

/** The layers laid over each other, the first lowest (straight alpha, "over"). */
function laidBack(width: number, height: number, layers: SplitLayer[]) {
  const out = new Float64Array(width * height * 4)
  for (const { x: lx, y: ly, pixels } of layers) {
    for (let y = 0; y < pixels.height; y++) {
      for (let x = 0; x < pixels.width; x++) {
        const from = 4 * (y * pixels.width + x)
        const to = 4 * ((y + ly) * width + x + lx)
        const a = pixels.data[from + 3] / 255
        const b = out[to + 3]
        const alpha = a + b * (1 - a)
        for (let k = 0; k < 3; k++) {
          const top = pixels.data[from + k] * a
          const below = out[to + k] * b * (1 - a)
          out[to + k] = alpha ? (top + below) / alpha : 0
        }
        out[to + 3] = alpha
      }
    }
  }
  return Array.from(out, (v, i) => (i % 4 === 3 ? Math.round(v * 255) : v))
}

/** Clear pixels are all the same: their colour shows nowhere. */
const seen = (data: ArrayLike<number>) =>
  Array.from({ length: data.length / 4 }, (_, i) =>
    data[4 * i + 3] === 0
      ? '0,0,0,0'
      : Array.from({ length: 4 }, (_, k) => Math.round(data[4 * i + k])).join()
  )

const ok = (p: Pixels) => {
  const out = splitPixels(p)
  if (!out.ok) throw new Error(`not split: ${out.reason}`)
  return out.layers
}

describe('a plain background and its subjects', () => {
  test('two blocks on white: 背景 and two subjects; laid back, the picture pixel for pixel', () => {
    const p = fixture()
    const layers = ok(p)
    expect(layers).toHaveLength(3)
    // The background is white all over: the subjects' places filled in.
    expect(layers[0]).toMatchObject({ x: 0, y: 0 })
    expect(layers[0].pixels.data.every((v) => v === 255)).toBe(true)
    expect(
      layers.slice(1).map((l) => [l.x, l.y, l.pixels.width, l.pixels.height])
    ).toEqual([
      [8, 8, 17, 28],
      [44, 8, 22, 28],
    ])
    expect(seen(laidBack(80, 54, layers))).toEqual(seen(p.data))
  })

  test('soft edges: clear in the background, kept in the subject; laid back the same', () => {
    const p = blank(40, 30, [10, 120, 200, 255])
    paint(p, 10, 8, 30, 22, [250, 40, 40, 255])
    // A ring of half-clear pixels round the block.
    paint(p, 9, 7, 31, 8, [250, 40, 40, 128])
    paint(p, 9, 22, 31, 23, [250, 40, 40, 128])
    const layers = ok(p)
    expect(layers).toHaveLength(2)
    const back = layers[0].pixels
    const at = (x: number, y: number) => [
      ...back.data.subarray(4 * (y * 40 + x), 4 * (y * 40 + x) + 4),
    ]
    expect(at(15, 7)).toEqual([0, 0, 0, 0])
    expect(at(15, 15)).toEqual([10, 120, 200, 255])
    expect(seen(laidBack(40, 30, layers))).toEqual(seen(p.data))
  })

  test('a clear background (after 去背景) splits too', () => {
    const p = blank(50, 40, [0, 0, 0, 0])
    paint(p, 5, 5, 20, 20, [0, 200, 0, 255])
    paint(p, 30, 10, 45, 35, [200, 0, 200, 255])
    const layers = ok(p)
    expect(layers).toHaveLength(3)
    expect(seen(laidBack(50, 40, layers))).toEqual(seen(p.data))
  })

  test('specks too small to be a subject stay in the background', () => {
    const p = blank(100, 100)
    paint(p, 20, 20, 60, 60, [0, 0, 0, 255])
    // 3 pixels: under 4 and under 0.03% of 10 000.
    paint(p, 80, 80, 83, 81, [255, 0, 0, 255])
    const layers = ok(p)
    expect(layers).toHaveLength(2)
    const back = layers[0].pixels.data
    expect([
      ...back.subarray(4 * (80 * 100 + 81), 4 * (80 * 100 + 81) + 4),
    ]).toEqual([255, 0, 0, 255])
    expect(seen(laidBack(100, 100, layers))).toEqual(seen(p.data))
  })

  test('twelve subjects split; laid back the same', () => {
    const p = blank(130, 40)
    for (let i = 0; i < 12; i++) {
      paint(p, 4 + i * 10, 10, 10 + i * 10, 20, [0, 0, 0, 255])
    }
    const layers = ok(p)
    expect(layers).toHaveLength(13)
    expect(seen(laidBack(130, 40, layers))).toEqual(seen(p.data))
  })
})

describe('what is kept as it is, and why', () => {
  test('thirteen subjects: too many', () => {
    const p = blank(140, 40)
    for (let i = 0; i < 13; i++) {
      paint(p, 4 + i * 10, 10, 10 + i * 10, 20, [0, 0, 0, 255])
    }
    expect(splitPixels(p)).toEqual({ ok: false, reason: 'too-many' })
  })

  test('a background of many colours along the edge: not plain', () => {
    const p = blank(60, 40)
    for (let x = 0; x < 60; x++) {
      paint(p, x, 0, x + 1, 40, [x * 4, 100, 255 - x * 4, 255])
    }
    expect(splitPixels(p)).toEqual({ ok: false, reason: 'not-flat' })
  })

  test('one colour all over, or all clear: nothing to split off', () => {
    expect(splitPixels(blank(40, 30))).toEqual({
      ok: false,
      reason: 'no-subject',
    })
    expect(splitPixels(blank(40, 30, [0, 0, 0, 0]))).toEqual({
      ok: false,
      reason: 'no-subject',
    })
  })

  test('over 2048 px a side: too big; 2048 × 2048 splits', () => {
    expect(splitPixels(blank(2049, 4))).toEqual({
      ok: false,
      reason: 'too-big',
    })
    expect(splitPixels(blank(4, 2049))).toEqual({
      ok: false,
      reason: 'too-big',
    })
    const p = blank(2048, 2048)
    paint(p, 100, 100, 200, 200, [0, 0, 0, 255])
    expect(splitPixels(p).ok).toBe(true)
  })
})

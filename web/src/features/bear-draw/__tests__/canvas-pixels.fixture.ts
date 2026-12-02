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
import { vi } from 'vitest'

/*
 * A 2D canvas for jsdom, which has none: each canvas keeps its pixels
 * (RGBA, all the same colour until something is put there), getImageData
 * and putImageData read and write them, drawImage copies another canvas's
 * (or a decoded file's `fill`) as its first pixel's colour: enough for the
 * tests, which use pictures of one colour. ImageData is made a plain
 * class.
 */

type Px = { data: Uint8ClampedArray; width: number; height: number }

class FakeImageData implements Px {
  data: Uint8ClampedArray
  width: number
  height: number
  constructor(data: Uint8ClampedArray, width: number, height: number) {
    this.data = data
    this.width = width
    this.height = height
  }
}

const pixels = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>()

/** The canvas's pixels; new ones are `fill` (default opaque mid grey). */
function pxOf(canvas: HTMLCanvasElement, fill = [128, 128, 128, 255]) {
  const size = canvas.width * canvas.height * 4
  let data = pixels.get(canvas)
  if (!data || data.length !== size) {
    data = new Uint8ClampedArray(size)
    for (let i = 0; i < size; i += 4) data.set(fill, i)
    pixels.set(canvas, data)
  }
  return data
}

/** Gives the canvas one colour. */
export function paint(canvas: HTMLCanvasElement, rgba: number[]) {
  pixels.delete(canvas)
  pxOf(canvas, rgba)
}

/** The colour of one pixel of the canvas. */
export function colorAt(canvas: HTMLCanvasElement, x = 0, y = 0): number[] {
  const i = (y * canvas.width + x) * 4
  const px = pxOf(canvas)
  return [px[i], px[i + 1], px[i + 2], px[i + 3]]
}

export type CanvasLog = {
  /** Every putImageData, by canvas. */
  puts: Array<{ canvas: HTMLCanvasElement; data: Uint8ClampedArray }>
  /** Every drawImage: the canvas drawn on, its size then, what was drawn. */
  draws: Array<{
    canvas: HTMLCanvasElement
    w: number
    h: number
    src: unknown
  }>
}

/** A decoded file as createImageBitmap gives it, of one colour. */
export type FakeBitmap = {
  width: number
  height: number
  fill: number[]
  close: () => void
}

const isFile = (v: unknown): v is FakeBitmap =>
  typeof v === 'object' && v !== null && 'fill' in v

/** Installs the fake canvas; returns what it saw. */
export function fakeCanvas(): CanvasLog {
  const log: CanvasLog = { puts: [], draws: [] }
  vi.stubGlobal('ImageData', FakeImageData)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    function (this: HTMLCanvasElement) {
      return {
        canvas: this,
        imageSmoothingQuality: 'low',
        getImageData: (_x: number, _y: number, w: number, h: number) =>
          new FakeImageData(new Uint8ClampedArray(pxOf(this)), w, h),
        putImageData: (img: Px) => {
          pixels.set(this, new Uint8ClampedArray(img.data))
          log.puts.push({ canvas: this, data: img.data })
        },
        drawImage: (src: unknown) => {
          log.draws.push({ canvas: this, w: this.width, h: this.height, src })
          if (src instanceof HTMLCanvasElement) paint(this, colorAt(src))
          else if (isFile(src)) paint(this, src.fill)
        },
        setTransform: () => {},
      } as never
    }
  )
  return log
}

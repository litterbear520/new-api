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
import type { AdjustKey, Adjustments } from '../types'

/*
 * 调色's pixels (T-21 … T-26), ported from the replica's
 * studio/image-adjust.js: pure functions over RGBA pixels, loaded only
 * when a picture is adjusted or the panel opens.
 */

/** RGBA pixels, as in ImageData. */
type Pixels = { data: Uint8ClampedArray; width: number; height: number }

const clamp = (n: number, low: number, high: number) =>
  Math.max(low, Math.min(high, n))

const luma = (data: Uint8ClampedArray, i: number) =>
  0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]

/**
 * 自动 (T-26): 黑色, 白色 and 自然饱和度 from the tones and colourfulness of
 * a small sample; only those that are not 0. Clear pixels do not count.
 */
export function automaticAdjustments(data: Uint8ClampedArray): Adjustments {
  const hist = new Uint32Array(256)
  let pixels = 0
  let chroma = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue
    hist[Math.round(luma(data, i))]++
    pixels++
    chroma +=
      Math.max(data[i], data[i + 1], data[i + 2]) -
      Math.min(data[i], data[i + 1], data[i + 2])
  }
  if (!pixels) return {}
  const quantile = (q: number) => {
    let count = 0
    for (let i = 0; i < 256; i++) {
      count += hist[i]
      if (count >= pixels * q) return i
    }
    return 255
  }
  const found: Adjustments = {
    blacks: clamp(Math.round((quantile(0.02) - 12) * 0.95), -60, 60),
    whites: clamp(Math.round((244 - quantile(0.98)) * 0.8), -45, 45),
    vibrance: clamp(Math.round((80 - chroma / pixels) * 0.18), 0, 18),
  }
  const out: Adjustments = {}
  for (const [k, v] of Object.entries(found) as [AdjustKey, number][]) {
    if (v) out[k] = v
  }
  return out
}

/** Adjusts the pixels in place; clear pixels and alpha stay as they are. */
export function adjustPixels(image: Pixels, settings: Adjustments) {
  const { data, width, height } = image
  if (!Object.values(settings).some(Boolean)) return
  const v = (key: AdjustKey) => (settings[key] ?? 0) / 100
  const light = v('light')
  const gain = 2 ** (2 * v('exposure'))
  const contrast = 2 ** (1.7 * v('contrast'))
  const highlights = v('highlights')
  const shadows = v('shadows')
  const whites = v('whites')
  const blacks = v('blacks')
  const saturation = v('saturation')
  const vibrance = v('vibrance')
  const warmth = v('temperature') * 36
  const tint = v('tint') * 30
  const sharp = v('sharpness')
  const clarity = v('clarity')
  const grain = v('grain')
  const vignette = v('vignette')
  const soft = v('softLight')
  const glow = v('glow')
  // The filters that read neighbours read the pixels as they were.
  const sample =
    sharp || clarity || soft || glow ? new Uint8ClampedArray(data) : data
  for (let y = 0; y < height; y++) {
    const ny = (2 * y + 1) / height - 1
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (!data[i + 3]) continue
      const r = sample[i]
      const g = sample[i + 1]
      const b = sample[i + 2]
      const lum = luma(sample, i)
      const t = lum / 255
      const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255
      const sat = (1 + saturation) * (1 + vibrance * (1 - chroma))
      let tone =
        light * 55 +
        highlights * 70 * t * t +
        shadows * 70 * (1 - t) * (1 - t) +
        whites * 75 * t ** 4 -
        blacks * 75 * (1 - t) ** 4
      if (sample !== data) {
        const neighbors =
          (luma(sample, i - (x ? 4 : 0)) +
            luma(sample, i + (x + 1 < width ? 4 : 0)) +
            luma(sample, i - (y ? 4 * width : 0)) +
            luma(sample, i + (y + 1 < height ? 4 * width : 0))) /
          4
        tone +=
          (lum - neighbors) * (sharp * 2 + clarity) +
          (neighbors - lum) * soft * 0.6 +
          soft * 18 * t +
          glow * 55 * (neighbors / 255) ** 2
      }
      if (grain) {
        const hash = Math.imul(x + 13, 73856093) ^ Math.imul(y + 17, 19349663)
        tone += grain * (((hash >>> 0) % 2039) / 2038 - 0.5) * 64
      }
      if (vignette) {
        const nx = (2 * x + 1) / width - 1
        tone -= vignette * 100 * Math.min(1, (nx * nx + ny * ny) / 2)
      }
      const base = ((lum + tone) * gain - 127.5) * contrast + 127.5
      data[i] = base + (r - lum) * sat * gain * contrast + warmth + tint * 0.35
      data[i + 1] = base + (g - lum) * sat * gain * contrast - tint * 0.65
      data[i + 2] =
        base + (b - lum) * sat * gain * contrast - warmth + tint * 0.35
    }
  }
}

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
import type { PictureLook } from './scene/look'
import { rotateVector } from './scene/rotation'

/*
 * How big a picture comes out as it looks (scene/look.ts), and how its
 * file is cut, mirrored and turned to get there: numbers only, so the
 * canvas can size a picture without loading picture-raster.ts.
 */

/** How big a drawing may get: its longer side, and its pixels if they say more. */
export type Limits = { side: number; pixels?: number }

/** Browsers refuse bigger canvases (Safari: about 16.7 million pixels). */
export const FULL: Limits = { side: 8192, pixels: 16_000_000 }

/**
 * How the file becomes the picture as it looks: its part `part` (file
 * pixels) is cut out at `scale`, then drawn into a `width` × `height`
 * canvas through `matrix` (a, b, c, d, e, f as in setTransform), which
 * mirrors and turns it about the canvas's centre.
 */
export type RasterPlan = {
  part: { x: number; y: number; w: number; h: number }
  scale: number
  width: number
  height: number
  matrix: [number, number, number, number, number, number]
}

export function rasterPlan(
  look: PictureLook,
  fileW: number,
  fileH: number,
  limits: Limits = FULL
): RasterPlan {
  const { crop, flipX, flipY, rotation } = look
  const part = {
    x: crop.x * fileW,
    y: crop.y * fileH,
    w: Math.max(1, crop.w * fileW),
    h: Math.max(1, crop.h * fileH),
  }
  const across = rotateVector(1, 0, rotation)
  const down = rotateVector(0, 1, rotation)
  const turnedW = Math.abs(across.x) * part.w + Math.abs(down.x) * part.h
  const turnedH = Math.abs(across.y) * part.w + Math.abs(down.y) * part.h
  const scale = Math.min(
    1,
    limits.side / turnedW,
    limits.side / turnedH,
    limits.pixels ? Math.sqrt(limits.pixels / (turnedW * turnedH)) : 1
  )
  const width = Math.max(1, Math.round(turnedW * scale))
  const height = Math.max(1, Math.round(turnedH * scale))
  const pw = part.w * scale
  const ph = part.h * scale
  // The cut-out part's x and y axes once mirrored and turned.
  const sx = flipX ? -1 : 1
  const sy = flipY ? -1 : 1
  const a = across.x * sx
  const b = across.y * sx
  const c = down.x * sy
  const d = down.y * sy
  const e = width / 2 - (a * pw) / 2 - (c * ph) / 2
  const f = height / 2 - (b * pw) / 2 - (d * ph) / 2
  return { part, scale, width, height, matrix: [a, b, c, d, e, f] }
}

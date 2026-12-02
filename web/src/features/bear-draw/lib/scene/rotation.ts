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

/* Rotated boxes. Ported from the Lovart replica's studio/rotation.js. */

export type Box = { x: number; y: number; w: number; h: number }
/** A box turned `rotation` degrees about its centre. */
export type Turned = Box & { rotation?: number }

/** Canvas y grows downwards, so positive angles turn clockwise. */
export function rotateVector(x: number, y: number, degrees = 0) {
  const angle = (degrees * Math.PI) / 180
  // Snaps cos 90° (6e-17) to 0 so quarter turns give exact boxes.
  const clean = (n: number) => (Math.abs(n) < 1e-12 ? 0 : n)
  const cos = clean(Math.cos(angle))
  const sin = clean(Math.sin(angle))
  return { x: x * cos - y * sin, y: x * sin + y * cos }
}

/** The upright box that holds the turned one. */
export function rotatedBox(item: Turned): Box {
  if (!item.rotation) return { x: item.x, y: item.y, w: item.w, h: item.h }
  const across = rotateVector(item.w, 0, item.rotation)
  const down = rotateVector(0, item.h, item.rotation)
  const w = Math.abs(across.x) + Math.abs(down.x)
  const h = Math.abs(across.y) + Math.abs(down.y)
  return { x: item.x + (item.w - w) / 2, y: item.y + (item.h - h) / 2, w, h }
}

/**
 * The box of the part x, y, w, h (in the item's own unturned units) once
 * it becomes the whole item: the part stays where it is on the canvas while
 * the centre it turns about moves.
 */
export function orientedRegion(
  item: Turned,
  x: number,
  y: number,
  w: number,
  h: number
): Box {
  const offset = rotateVector(
    x + (w - item.w) / 2,
    y + (h - item.h) / 2,
    item.rotation
  )
  return {
    x: item.x + item.w / 2 + offset.x - w / 2,
    y: item.y + item.h / 2 + offset.y - h / 2,
    w,
    h,
  }
}

/**
 * The item resized by dragging its bottom-right corner dx, dy on screen.
 * The drag is read along the item's own sides; the top-left corner stays.
 * `keepShape`: the side that changed more leads and the other follows.
 */
export function resizedFromCorner(
  item: Turned,
  dx: number,
  dy: number,
  keepShape = false
): Box {
  const local = rotateVector(dx, dy, -(item.rotation || 0))
  const size = (v: number) => Math.max(1, Math.min(32768, Math.round(v)))
  let w = item.w + local.x
  let h = item.h + local.y
  if (keepShape) {
    const kw = w / item.w
    const kh = h / item.h
    const k = Math.abs(kw - 1) >= Math.abs(kh - 1) ? kw : kh
    w = item.w * k
    h = item.h * k
  }
  return orientedRegion(item, 0, 0, size(w), size(h))
}

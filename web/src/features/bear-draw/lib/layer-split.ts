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

/*
 * 拆分图层 of a picture on a plain background (M-30, M-33), as the
 * replica's server does it (server/image-layers.mjs flatMask, separate),
 * on RGBA pixels so that a worker runs it (split.worker.ts). The layers
 * laid back over each other are the picture again, pixel for pixel.
 */

/** RGBA pixels, row by row (an ImageData). */
export type Pixels = { width: number; height: number; data: Uint8ClampedArray }

/** One layer: its pixels and where its top-left corner is in the picture. */
export type SplitLayer = { x: number; y: number; pixels: Pixels }

export type SplitFailure = 'too-big' | 'not-flat' | 'no-subject' | 'too-many'

/** The background first, then the subjects in reading order. */
export type SplitOutcome =
  | { ok: true; layers: SplitLayer[] }
  | { ok: false; reason: SplitFailure }

/**
 * The largest picture split, at its file's own pixels (it is never made
 * smaller first): 2048 a side.
 */
export const SPLIT_LIMIT = { side: 2048 }

/** A background is one colour on this share of the edge pixels. */
const FLAT_EDGE = 0.92
/** More subjects than this: not a plain picture to split. */
const MAX_SUBJECTS = 12

/** Calls `visit` with the pixels left, right, above and below `i`. */
function adjacent(i: number, w: number, n: number, visit: (k: number) => void) {
  const x = i % w
  if (x) visit(i - 1)
  if (x + 1 < w) visit(i + 1)
  if (i >= w) visit(i - w)
  if (i + w < n) visit(i + w)
}

/** Every pixel as one number; all clear pixels count as one colour. */
function colours(p: Pixels): Uint32Array {
  const n = p.width * p.height
  const out = new Uint32Array(n)
  const d = p.data
  for (let i = 0; i < n; i++) {
    const a = d[4 * i + 3]
    out[i] = a
      ? ((d[4 * i] << 24) | (d[4 * i + 1] << 16) | (d[4 * i + 2] << 8) | a) >>>
        0
      : 0
  }
  return out
}

/**
 * Which subject each pixel belongs to (1 … 12; 0 for the background), or
 * why there is none: a background is the colour of 92% of the edge, a
 * subject four-connected pixels of other colours, at least 4 of them and
 * 0.03% of the picture (smaller specks stay in the background).
 */
export function flatMask(p: Pixels): Uint8Array | SplitFailure {
  const { width: w, height: h } = p
  const n = w * h
  const colour = colours(p)
  const counts = new Map<number, number>()
  let edges = 0
  for (let i = 0; i < n; i++) {
    const x = i % w
    if (i < w || i >= n - w || x === 0 || x === w - 1) {
      counts.set(colour[i], (counts.get(colour[i]) ?? 0) + 1)
      edges++
    }
  }
  let background = 0
  let most = -1
  for (const [c, k] of counts) {
    if (k > most) {
      most = k
      background = c
    }
  }
  if (most < edges * FLAT_EDGE) return 'not-flat'
  const labels = new Uint8Array(n)
  const queue = new Int32Array(n)
  /** Seen, but too small to be a subject. */
  const SPECK = 255
  const least = Math.max(4, n * 0.0003)
  let id = 0
  for (let seed = 0; seed < n; seed++) {
    if (labels[seed] || colour[seed] === background) continue
    let head = 0
    let tail = 1
    queue[0] = seed
    labels[seed] = SPECK
    while (head < tail) {
      adjacent(queue[head++], w, n, (k) => {
        if (!labels[k] && colour[k] !== background) {
          labels[k] = SPECK
          queue[tail++] = k
        }
      })
    }
    if (tail >= least) {
      if (++id > MAX_SUBJECTS) return 'too-many'
      for (let j = 0; j < tail; j++) labels[queue[j]] = id
    }
  }
  if (!id) return 'no-subject'
  for (let i = 0; i < n; i++) if (labels[i] === SPECK) labels[i] = 0
  return labels
}

const blank = (width: number, height: number): Pixels => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4),
})

/**
 * The layers of `mask`: the background, where each subject's opaque pixels
 * take the colour of the nearest background pixel and its soft edge goes
 * clear, then each subject cut out to the box around it.
 */
export function separate(p: Pixels, mask: Uint8Array): SplitOutcome {
  const { width: w, data } = p
  const n = mask.length
  const boxes = new Map<
    number,
    { left: number; right: number; top: number; bottom: number }
  >()
  const nearest = new Int32Array(n).fill(-1)
  const queue = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    const k = mask[i]
    if (!k) {
      nearest[i] = i
      continue
    }
    if (!data[4 * i + 3]) continue
    const x = i % w
    const y = Math.floor(i / w)
    const b = boxes.get(k)
    if (!b) boxes.set(k, { left: x, right: x, top: y, bottom: y })
    else {
      b.left = Math.min(b.left, x)
      b.right = Math.max(b.right, x)
      b.top = Math.min(b.top, y)
      b.bottom = Math.max(b.bottom, y)
    }
  }
  if (!boxes.size) return { ok: false, reason: 'no-subject' }
  // The background grows into the subjects, one pixel ring at a time.
  let head = 0
  let tail = 0
  for (let i = 0; i < n; i++) {
    if (mask[i]) continue
    adjacent(i, w, n, (k) => {
      if (nearest[k] < 0) {
        nearest[k] = i
        queue[tail++] = k
      }
    })
  }
  if (!tail) return { ok: false, reason: 'no-subject' }
  while (head < tail) {
    const i = queue[head++]
    adjacent(i, w, n, (k) => {
      if (nearest[k] < 0) {
        nearest[k] = nearest[i]
        queue[tail++] = k
      }
    })
  }
  const back = blank(w, p.height)
  back.data.set(data)
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue
    if (data[4 * i + 3] === 255) {
      const from = 4 * nearest[i]
      back.data.set(data.subarray(from, from + 4), 4 * i)
    } else {
      back.data.fill(0, 4 * i, 4 * i + 4)
    }
  }
  const layers: SplitLayer[] = [{ x: 0, y: 0, pixels: back }]
  for (const [id, b] of boxes) {
    const part = blank(b.right - b.left + 1, b.bottom - b.top + 1)
    for (let y = b.top; y <= b.bottom; y++) {
      for (let x = b.left; x <= b.right; x++) {
        const i = y * w + x
        if (mask[i] !== id) continue
        const to = 4 * ((y - b.top) * part.width + x - b.left)
        part.data.set(data.subarray(4 * i, 4 * i + 4), to)
      }
    }
    layers.push({ x: b.left, y: b.top, pixels: part })
  }
  return { ok: true, layers }
}

/** 拆分图层 of the picture's pixels as it looks. */
export function splitPixels(p: Pixels): SplitOutcome {
  const { width: w, height: h } = p
  if (!w || !h || w > SPLIT_LIMIT.side || h > SPLIT_LIMIT.side) {
    return { ok: false, reason: 'too-big' }
  }
  const mask = flatMask(p)
  return typeof mask === 'string'
    ? { ok: false, reason: mask }
    : separate(p, mask)
}

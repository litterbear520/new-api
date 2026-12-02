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
import type { Adjustments, ImageItem, Rect01 } from '../../types'
import { hasAdjustments, sameAdjustments } from './adjustments'
import { imageBox } from './layout'
import { orientedRegion } from './rotation'

/*
 * How a picture looks once it is cropped, colour-adjusted, mirrored and
 * turned on the canvas. The file itself never changes: the canvas shows
 * it through CSS from this (and pixels it works out for 调色), and 下载,
 * 矢量化 and later exports draw it from this too.
 */

/** The whole picture. */
export const WHOLE: Rect01 = { x: 0, y: 0, w: 1, h: 1 }

/**
 * A picture as it looks: the part of its file it shows, its colours
 * adjusted, mirrored within that part, then turned about the centre of
 * its box.
 */
export type PictureLook = {
  /** The part of the file shown, 0..1 of the file's size. */
  crop: Rect01
  /** 调色 of that part, before it is mirrored and turned. */
  adjustments?: Adjustments
  /** Mirrored left to right, top to bottom (the part, not the file). */
  flipX: boolean
  flipY: boolean
  /** Degrees clockwise, 0 ≤ rotation < 360. */
  rotation: number
}

/** Any number of degrees as one turn, 0 ≤ result < 360. */
export function turnOf(degrees: number | undefined): number {
  if (!degrees || !Number.isFinite(degrees)) return 0
  const r = ((degrees % 360) + 360) % 360
  // -0 and a float a hair under 360 are no turn.
  return r === 0 || 360 - r < 1e-9 ? 0 : r
}

export function pictureLook(it: ImageItem): PictureLook {
  return {
    crop: it.crop ?? WHOLE,
    adjustments: hasAdjustments(it.adjustments) ? it.adjustments : undefined,
    flipX: !!it.flipX,
    flipY: !!it.flipY,
    rotation: turnOf(it.rotation),
  }
}

const sameRect = (a: Rect01, b: Rect01) =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

const whole = (r: Rect01) => sameRect(r, WHOLE)

/** What two pictures can show alike or not (sameLook). */
export type LookPart = 'file' | 'crop' | 'flip' | 'turn' | 'adjustments'

const EVERY: readonly LookPart[] = [
  'file',
  'crop',
  'flip',
  'turn',
  'adjustments',
]

/**
 * Where a point of the picture's box (before its turn) lands on its file:
 * what 圈选's marks and 裁剪's box are drawn on.
 */
export const PLACED: readonly LookPart[] = ['file', 'crop', 'flip']

/**
 * The two pictures look alike in `parts` (all of them by default), by
 * value: a scene read back from storage or merged from another tab holds
 * equal copies, not the same objects.
 */
export function sameLook(
  a: ImageItem,
  b: ImageItem,
  parts: readonly LookPart[] = EVERY
): boolean {
  const p = pictureLook(a)
  const q = pictureLook(b)
  return parts.every((part) => {
    switch (part) {
      case 'file':
        return a.img?.id === b.img?.id
      case 'crop':
        return sameRect(p.crop, q.crop)
      case 'flip':
        return p.flipX === q.flipX && p.flipY === q.flipY
      case 'turn':
        return p.rotation === q.rotation
      case 'adjustments':
        return sameAdjustments(p.adjustments, q.adjustments)
    }
  })
}

/** Cropped, adjusted, mirrored or turned: anything but the file as it is. */
export function isEdited(look: PictureLook): boolean {
  return (
    !whole(look.crop) ||
    hasAdjustments(look.adjustments) ||
    look.flipX ||
    look.flipY ||
    look.rotation !== 0
  )
}

const unit = (v: number) => Math.min(1, Math.max(0, v))

/**
 * A crop as stored: inside the file, x + w and y + h at most 1. Float
 * arithmetic on a mirrored part touching an edge can land a hair outside
 * (x = -1e-16), which storage would drop.
 */
export function cropIn(r: Rect01): Rect01 {
  const x = unit(r.x)
  const y = unit(r.y)
  return { x, y, w: Math.min(r.w, 1 - x), h: Math.min(r.h, 1 - y) }
}

/** A point of the shown picture (0..1 of its box, before the turn) on its file (0..1). */
export function onFile(
  look: PictureLook,
  u: number,
  v: number
): [number, number] {
  const { crop, flipX, flipY } = look
  return [
    crop.x + crop.w * (flipX ? 1 - u : u),
    crop.y + crop.h * (flipY ? 1 - v : v),
  ]
}

/** The pixel size of what the picture shows: its file's, cut to the crop. */
export function shownPixels(it: ImageItem): { w: number; h: number } {
  const crop = it.crop ?? WHOLE
  return {
    w: Math.max(1, Math.round(it.natural.w * crop.w)),
    h: Math.max(1, Math.round(it.natural.h * crop.h)),
  }
}

/**
 * The box of a picture `width` wide that shows `crop` of its file: the
 * part's shape, as settling gives a picture without a crop its file's.
 */
export function partBox(
  natural: { w: number; h: number },
  crop: Rect01,
  width: number
): { w: number; h: number } {
  return imageBox({ w: natural.w * crop.w, h: natural.h * crop.h }, width)
}

/**
 * The picture cropped to `region` (0..1 of what it shows now, as seen:
 * mirrored and before the turn): its box becomes that part's, where that
 * part is on the canvas, and its crop that part of the file. Cropping a
 * cropped picture crops what it shows.
 */
export function cropped(
  it: ImageItem,
  region: Rect01
): Pick<ImageItem, 'x' | 'y' | 'w' | 'h' | 'crop' | 'sized'> {
  const from = it.crop ?? WHOLE
  const box = orientedRegion(
    it,
    it.w * region.x,
    it.h * region.y,
    Math.max(1, it.w * region.w),
    Math.max(1, it.h * region.h)
  )
  const x = it.flipX ? 1 - region.x - region.w : region.x
  const y = it.flipY ? 1 - region.y - region.h : region.y
  const crop = cropIn({
    x: from.x + from.w * x,
    y: from.y + from.h * y,
    w: from.w * region.w,
    h: from.h * region.h,
  })
  return { ...box, crop, sized: true }
}

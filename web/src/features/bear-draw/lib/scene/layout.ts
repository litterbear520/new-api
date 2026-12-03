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
import type { FrameItem, GroupItem, ImageItem, Item, Rect01 } from '../../types'
import { type Box, rotatedBox, rotateVector } from './rotation'

/*
 * How a frame in auto layout places its children: the old canvas's rows
 * (flow: at most five per row, wrapping), not the replica's single row.
 */

/** World units = picture pixels at 100%. */
export const LAY = {
  pad: 40,
  gap: 32,
  rowGap: 40,
  maxRowW: 5400,
  maxPerRow: 5,
  emptyW: 640,
  emptyH: 360,
  groupGap: 320,
  maxDisplayW: 1200,
}

export function union(a: Box | null, b: Box | null): Box | null {
  if (!a) return b
  if (!b) return a
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  }
}

export type Size = { w: number; h: number }
export type FlowResult = {
  pos: Array<{ x: number; y: number }>
  w: number
  h: number
}

/**
 * A frame's pictures in rows: at most five per row, a row wraps before it
 * gets wider than LAY.maxRowW. Positions are relative to the frame.
 */
export function flow(items: Size[]): FlowResult {
  const pos: FlowResult['pos'] = []
  let x = LAY.pad
  let y = LAY.pad
  let rowH = 0
  let count = 0
  let maxX = 0
  for (const it of items) {
    const full = x + it.w > LAY.maxRowW - LAY.pad || count >= LAY.maxPerRow
    if (count > 0 && full) {
      x = LAY.pad
      y += rowH + LAY.rowGap
      rowH = 0
      count = 0
    }
    pos.push({ x, y })
    x += it.w + LAY.gap
    rowH = Math.max(rowH, it.h)
    count++
    maxX = Math.max(maxX, x - LAY.gap)
  }
  if (!items.length) return { pos, w: LAY.emptyW, h: LAY.emptyH }
  return { pos, w: maxX + LAY.pad, h: y + rowH + LAY.pad }
}

/** Shown size: the user's width, else the picture's width up to 1200. */
export function dispSize(
  w: number,
  h: number,
  dw?: number | null
): [number, number] {
  const d = dw || Math.min(w, LAY.maxDisplayW)
  return [d, (d * h) / w]
}

/** The most objects a scene takes; operations that would pass it change nothing. */
export const MAX_ITEMS = 1000

export type Bounds = { left: number; top: number; w: number; h: number }

/** The whole-unit box around the objects' turned boxes; null for none. */
export function bounds(list: readonly Item[]): Bounds | null {
  if (!list.length) return null
  const boxes = list.map(rotatedBox)
  const left = Math.min(...boxes.map((b) => b.x))
  const top = Math.min(...boxes.map((b) => b.y))
  const w = Math.ceil(Math.max(...boxes.map((b) => b.x + b.w)) - left)
  const h = Math.ceil(Math.max(...boxes.map((b) => b.y + b.h)) - top)
  return { left, top, w: Math.max(1, w), h: Math.max(1, h) }
}

/**
 * The place a cropped picture keeps in an auto frame: its whole file's at
 * the size it shows the part (w / crop.w by h / crop.h), turned as it is,
 * so that cropping moves nothing. `dx`, `dy` are where the part's own box
 * sits from that place's top-left: where the part is in the file, mirrored
 * when the picture is. Sizes alone decide them, so laying out again lands
 * on the same numbers.
 */
export function croppedPlace(
  it: Pick<ImageItem, 'w' | 'h' | 'flipX' | 'flipY' | 'rotation'> & {
    crop: Rect01
  }
): { w: number; h: number; dx: number; dy: number } {
  const { crop } = it
  const fullW = it.w / crop.w
  const fullH = it.h / crop.h
  const ox = (it.flipX ? 1 - crop.x - crop.w : crop.x) * fullW
  const oy = (it.flipY ? 1 - crop.y - crop.h : crop.y) * fullH
  const turned = rotatedBox({
    x: 0,
    y: 0,
    w: fullW,
    h: fullH,
    rotation: it.rotation,
  })
  // From the whole's centre to the part's, turned with the picture.
  const v = rotateVector(
    ox + (it.w - fullW) / 2,
    oy + (it.h - fullH) / 2,
    it.rotation
  )
  return {
    w: turned.w,
    h: turned.h,
    dx: (turned.w - it.w) / 2 + v.x,
    dy: (turned.h - it.h) / 2 + v.y,
  }
}

/**
 * The box a child takes in an auto frame, and where it sits in that box.
 * `near`: the child is where it goes when it is this close (in world
 * units), as the group a layer keeps lands a float step away from it.
 */
type Place = { w: number; h: number; dx: number; dy: number; near?: number }

/**
 * The place a split picture's group keeps (GroupItem.slot): the place
 * the picture took, found from its background layer's turned box, which
 * is the part `slot` of it; dx, dy are the group's box from the place's
 * top-left. None when that layer is gone from the group.
 */
function keptPlace(
  group: GroupItem,
  find: (id: string) => Item | undefined
): Place | null {
  const { slot } = group
  const back = slot && find(slot.id)
  if (!slot || back?.frameId !== group.id) return null
  const b = rotatedBox(back)
  const p = croppedPlace({ w: b.w, h: b.h, crop: slot })
  return {
    w: p.w,
    h: p.h,
    dx: p.dx + group.x - b.x,
    dy: p.dy + group.y - b.y,
    near: 1e-6,
  }
}

/**
 * The frame's children placed in rows from the frame's top-left corner, in
 * the order given, and the frame sized to hold them. A turned child is
 * placed by the upright box around it, a cropped picture by its whole
 * file's (croppedPlace), a group with a slot by the place its background
 * layer keeps (`find` looks that layer up), whatever its other layers do.
 * Fixed sides keep their size. Unchanged objects come back as the same
 * objects.
 */
export function layoutFrame(
  frame: FrameItem,
  children: readonly Item[],
  find: (id: string) => Item | undefined = () => undefined
): { frame: FrameItem; children: Item[] } {
  const places = children.map((child): Place => {
    if (child.kind === 'image' && child.crop) {
      return croppedPlace({ ...child, crop: child.crop })
    }
    const kept = child.kind === 'group' ? keptPlace(child, find) : null
    if (kept) return kept
    const b = rotatedBox(child)
    return { w: b.w, h: b.h, dx: child.x - b.x, dy: child.y - b.y }
  })
  const rows = flow(places)
  const placed = children.map((child, i) => {
    const { dx, dy, near = 0 } = places[i]
    const x = frame.x + rows.pos[i].x + dx
    const y = frame.y + rows.pos[i].y + dy
    const there = Math.abs(x - child.x) <= near && Math.abs(y - child.y) <= near
    return there ? child : { ...child, x, y }
  })
  const w = frame.fixedWidth ? frame.w : rows.w
  const h = frame.fixedHeight ? frame.h : rows.h
  const sized = w === frame.w && h === frame.h ? frame : { ...frame, w, h }
  return { frame: sized, children: placed }
}

/**
 * Where the old canvas put a frame or picture that had no place yet: one
 * gap below all the boxes (unioned in the order given), at `left` or else
 * at their left edge; 0, 0 when there are none.
 */
export function placeBelow(
  boxes: Iterable<Box>,
  left?: number
): { x: number; y: number } {
  let r: Box | null = null
  for (const b of boxes) r = union(r, b)
  if (!r) return { x: 0, y: 0 }
  return { x: left ?? r.x, y: r.y + r.h + LAY.groupGap }
}

/**
 * The box a picture of this pixel size shows in: `width` wide when the
 * user sized it, else as wide as the picture up to 1200. A missing size
 * counts as 1024, as the old canvas read it.
 */
export function imageBox(
  natural: { w: number; h: number },
  width?: number
): { w: number; h: number } {
  const [w, h] = dispSize(
    Math.max(1, natural.w || 1024),
    Math.max(1, natural.h || 1024),
    width
  )
  return { w, h }
}

/**
 * Frame size presets. A ratio keeps the frame's width; A4 and 网页 are
 * fixed sizes.
 */
export const FRAME_PRESETS = [
  { name: '1:1', w: 1, h: 1, ratio: true },
  { name: '2:3', w: 2, h: 3, ratio: true },
  { name: '9:16', w: 9, h: 16, ratio: true },
  { name: '3:2', w: 3, h: 2, ratio: true },
  { name: '16:9', w: 16, h: 9, ratio: true },
  { name: 'A4', w: 1024, h: 1754, ratio: false },
  { name: '网页', w: 1366, h: 768, ratio: false },
] as const

export type FramePresetName = (typeof FRAME_PRESETS)[number]['name']

/** The size a frame `width` wide takes for the preset; sides stay ≤ 32768. */
export function presetSize(
  name: FramePresetName,
  width: number
): { w: number; h: number } {
  const p = FRAME_PRESETS.find((it) => it.name === name) ?? FRAME_PRESETS[0]
  const w = p.ratio
    ? Math.min(Math.round(width), Math.floor((32768 * p.w) / p.h))
    : p.w
  return { w, h: Math.max(1, Math.round((w * p.h) / p.w)) }
}

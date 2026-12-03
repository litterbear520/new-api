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
import type { Item, Ratio } from '../../types'
import { union } from '../scene/layout'
import { lockedIn, mergePlan, selectionRoots, visibleItems } from '../scene/ops'
import { rotatedBox } from '../scene/rotation'
import type { Corner, Ctx, FrameRec, MarkRec, NodeRec } from './context'
import { BARS_BOTTOM, clamp, MAX_S, MIN_S, markAnchor } from './geometry'
import type { Camera, MarkState, Point, Rect, SelectionKind } from './types'

/* Read-only questions about the canvas state (no side effects). */

export const toWorld = (c: Ctx, p: Point): Point => ({
  x: (p.x - c.cam.x) / c.cam.s,
  y: (p.y - c.cam.y) / c.cam.s,
})

export const local = (
  c: Ctx,
  e: { clientX: number; clientY: number }
): Point => ({ x: e.clientX - c.rect.left, y: e.clientY - c.rect.top })

export function measure(c: Ctx) {
  const r = c.d.el.getBoundingClientRect()
  c.rect = { left: r.left, top: r.top }
}

/** World box → screen box. */
export const sRect = (c: Ctx, x: number, y: number, w: number, h: number) => ({
  x: x * c.cam.s + c.cam.x,
  y: y * c.cam.s + c.cam.y,
  w: w * c.cam.s,
  h: h * c.cam.s,
})
export const nRect = (c: Ctx, n: NodeRec) => sRect(c, n.ax, n.ay, n.dw, n.dh)
export const gRect = (c: Ctx, g: FrameRec) => sRect(c, g.x, g.y, g.w, g.h)

/** The part of the world on screen. */
export const viewWorld = (c: Ctx): Rect => ({
  x: -c.cam.x / c.cam.s,
  y: -c.cam.y / c.cam.s,
  w: c.W / c.cam.s,
  h: c.H / c.cam.s,
})

/**
 * For a result that comes back later (a file read, a decode, a comparison
 * or 圈选 waiting for a full picture): whether it still counts when it
 * comes. It does while this canvas lives, shows the project it showed when
 * asked, and `still` holds (the picture shows the same file, the request
 * was not taken back).
 */
export function ticket(c: Ctx, still?: () => boolean): () => boolean {
  const epoch = c.epoch
  return () => c.alive && c.epoch === epoch && (still?.() ?? true)
}

/** Money as the page writes it (CanvasOptions.formatCost). */
export const costText = (c: Ctx, usd: number) =>
  c.o.formatCost ? c.o.formatCost(usd) : `$${usd.toFixed(usd < 0.1 ? 3 : 2)}`

/**
 * What a picture drawn from one picture at `ratio` is likely to cost, as
 * the page writes money; null when that is not known.
 */
export function editCost(c: Ctx, ratio: Ratio): string | null {
  const usd = c.o.estimateEdit?.(ratio)
  return usd == null ? null : costText(c, usd)
}

/**
 * 合并图层 is offered: the selection merges (ops.ts mergePlan), and the
 * page stores what it makes (merge-layers.ts). One with something locked
 * is offered too: it then says why it does not merge.
 */
export function mergeable(c: Ctx): boolean {
  if (c.readOnly || !c.o.storePicture || c.sel.size < 2) return false
  const plan = mergePlan(c.scene, [...c.sel])
  return typeof plan !== 'string' || plan === 'locked'
}

/** The pictures' own tools may change the canvas (also on narrow cards). */
export const editsPictures = (c: Ctx): boolean => !c.readOnly || c.pictureTools

export const firstOf = <T>(set: Set<T>): T | undefined =>
  set.values().next().value

export function selKind(c: Ctx): SelectionKind | null {
  if (!c.sel.size) return null
  if (c.sel.size > 1) return 'multi'
  const f = firstOf(c.sel) ?? ''
  if (c.frames.has(f)) return 'frame'
  return c.nodes.has(f) ? 'image' : 'object'
}

/** An object shown on the canvas (any kind). */
export const isShown = (c: Ctx, id: string): boolean =>
  c.nodes.has(id) || c.frames.has(id) || c.objs.has(id)

/** Where the object is drawn (world), turned: the upright box around it. */
export function drawnRect(c: Ctx, id: string): Rect | null {
  const n = c.nodes.get(id)
  if (n) {
    const r = { x: n.ax, y: n.ay, w: n.dw, h: n.dh }
    return rotatedBox({ ...r, rotation: n.it.rotation })
  }
  const g = c.frames.get(id) ?? c.objs.get(id)
  if (!g) return null
  return rotatedBox({ x: g.x, y: g.y, w: g.w, h: g.h, rotation: g.it.rotation })
}

export function selNode(c: Ctx): NodeRec | null {
  if (selKind(c) !== 'image') return null
  return c.nodes.get(firstOf(c.sel) ?? '') ?? null
}

/** Whether 实际生图提示词 has something to show for this picture. */
export const hasSentPrompt = (c: Ctx, n: NodeRec): boolean =>
  c.o.sentPrompt?.(n.it) ?? n.it.meta.sent != null

/** The picture the 圈选 tool works on: one selected, finished picture. */
export function markNode(c: Ctx): NodeRec | null {
  const n = selNode(c)
  return n && n.status === 'ready' ? n : null
}

/** The frame shown around the picture, if any. */
export const frameOf = (c: Ctx, n: NodeRec): FrameRec | undefined =>
  n.it.frameId === undefined ? undefined : c.frames.get(n.it.frameId)

/** A frame's pictures in its order. */
export const kidsOf = (c: Ctx, id: string): NodeRec[] =>
  (c.kids.get(id) ?? []).flatMap((k) => c.nodes.get(k) ?? [])

export function markRec(m: MarkState, i: number): MarkRec {
  const pts = m.pts.map(([u, v]): [number, number] => [Number(u), Number(v)])
  const [ax, ay] = markAnchor(pts)
  return { n: i + 1, pts, closed: !!m.closed, note: m.note || '', ax, ay }
}

/** The pictures with these ids (unknown ids skipped). */
export const recsOf = (c: Ctx, ids: Iterable<string>): NodeRec[] =>
  [...ids].flatMap((id) => c.nodes.get(id) ?? [])

/** Everything on the canvas: frames and what is outside them. */
export function contentBounds(c: Ctx): Rect | null {
  let r: Rect | null = null
  for (const id of c.frames.keys()) r = union(r, drawnRect(c, id))
  for (const n of c.nodes.values()) {
    if (!frameOf(c, n)) r = union(r, drawnRect(c, n.id))
  }
  for (const o of c.objs.values()) {
    if (!o.it.frameId || !c.frames.has(o.it.frameId)) {
      r = union(r, drawnRect(c, o.id))
    }
  }
  return r
}

export function boundsOf(c: Ctx, ids: string[]): Rect | null {
  let r: Rect | null = null
  for (const id of ids) r = union(r, drawnRect(c, id))
  return r
}

const ALL_CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']

/**
 * The handles an object has while it alone is selected: pictures keep
 * their ratio from any corner, other objects resize from the bottom-right
 * one. Nothing locked changes; an auto frame sizes itself; frames and
 * groups do not turn, nor does a picture an auto frame lays out.
 */
export function handlesOf(
  c: Ctx,
  it: Item
): { corners: readonly Corner[]; rotate: boolean } {
  if (c.readOnly || lockedIn(c.scene, it.id)) {
    return { corners: [], rotate: false }
  }
  switch (it.kind) {
    case 'image': {
      const f = it.frameId ? c.frames.get(it.frameId) : undefined
      return { corners: ALL_CORNERS, rotate: f?.it.layoutMode !== 'auto' }
    }
    case 'frame':
      return it.layoutMode === 'auto'
        ? { corners: [], rotate: false }
        : { corners: ['se'], rotate: false }
    case 'group':
      return { corners: ['se'], rotate: false }
    default:
      return { corners: ['se'], rotate: true }
  }
}

/** The one selected object as shown. */
export function selItem(c: Ctx): Item | null {
  if (c.sel.size !== 1) return null
  const id = firstOf(c.sel) ?? ''
  return (
    c.nodes.get(id)?.it ?? c.frames.get(id)?.it ?? c.objs.get(id)?.it ?? null
  )
}

/**
 * The tops of the selection when it can go into a new frame or group:
 * two or more, all shown and none locked (createContainer); else null.
 */
export function containable(c: Ctx): string[] | null {
  const roots = selectionRoots(c.scene, [...c.sel])
  if (roots.length < 2) return null
  const shown = new Set(visibleItems(c.scene))
  const ok = roots.every((it) => shown.has(it) && !lockedIn(c.scene, it.id))
  return ok ? roots.map((it) => it.id) : null
}

/**
 * A picture tool's view of its picture: the camera that shows object `id`
 * (or a box of the world) whole and centred in `room` (screen px), at the
 * zoom it has unless it does not fit, or (`grow`) as large as fits up to
 * 100%. Null when it is in the room already (unless `grow`) or there is no
 * room.
 */
export function cameraShowing(
  c: Ctx,
  target: string | Rect,
  room: Rect,
  grow: boolean
): Camera | null {
  const r = typeof target === 'string' ? drawnRect(c, target) : target
  if (!r || room.w < 40 || room.h < 40) return null
  const on = sRect(c, r.x, r.y, r.w, r.h)
  const within =
    on.x >= room.x &&
    on.y >= room.y &&
    on.x + on.w <= room.x + room.w &&
    on.y + on.h <= room.y + room.h
  if (within && !grow) return null
  const fits = Math.min(room.w / r.w, room.h / r.h)
  const s = clamp(Math.min(fits, grow ? 1 : c.cam.s), MIN_S, MAX_S)
  return {
    s,
    x: room.x + room.w / 2 - (r.x + r.w / 2) * s,
    y: room.y + room.h / 2 - (r.y + r.h / 2) * s,
  }
}

/**
 * A picture tool's panel (调色, 改文字) and its picture: the camera that
 * puts the picture where the panel leaves it in view. On narrow cards (the
 * panel a sheet along the bottom) above it, as large as fits; elsewhere
 * beside the panel when the panel covers it. Null when it is in view.
 */
export function cameraBeside(
  c: Ctx,
  id: string,
  panel: HTMLElement
): Camera | null {
  measure(c)
  const p = panel.getBoundingClientRect()
  const left = p.left - c.rect.left
  const top = p.top - c.rect.top
  const sheet = c.pictureTools
  const r = drawnRect(c, id)
  if (!r || !c.W) return null
  const on = sRect(c, r.x, r.y, r.w, r.h)
  const covered =
    on.x < left + p.width &&
    on.x + on.w > left &&
    on.y < top + p.height &&
    on.y + on.h > top
  if (!sheet && !covered) return null
  // The picture's toolbar goes under it.
  const bar = Math.max(c.tbH, 44) + 24 + 8
  return cameraShowing(
    c,
    id,
    {
      x: 8,
      y: BARS_BOTTOM + 8,
      w: (sheet ? c.W : left) - 16,
      h: (sheet ? top : c.H - 72) - BARS_BOTTOM - 8 - bar,
    },
    sheet
  )
}

/**
 * A picture with its toolbar `below` px under it (gap and bar), in `room`
 * (screen px): the camera that moves the view up just far enough for the
 * bar, or, when the picture and its bar are taller than the room, zooms
 * out until they fit, the picture's top at the room's and its middle where
 * it was across. Null when the bar fits already, or there is no room.
 */
export function cameraLifting(
  cam: Camera,
  on: Rect,
  room: Rect,
  below: number
): Camera | null {
  const over = on.y + on.h + below - (room.y + room.h)
  if (over <= 0 || room.h - below < 40) return null
  if (on.h + below <= room.h) return { ...cam, y: cam.y - over }
  const s = clamp((cam.s * (room.h - below)) / on.h, MIN_S, MAX_S)
  const k = s / cam.s
  const cx = on.x + on.w / 2
  return { s, x: cx - (cx - cam.x) * k, y: room.y - (on.y - cam.y) * k }
}

/**
 * How far past the picture 裁剪's handles take a press (canvas.css): a
 * finger's 44 px about a handle's middle, else its own 6 px.
 */
export function cropReach(c: Ctx): number {
  if (c.picture?.kind !== 'crop') return 0
  const coarse =
    typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  return c.pictureTools || coarse ? 22 : 6
}

/** The gap between a picture and its toolbar: clear of 裁剪's handles. */
export const pictureBarGap = (c: Ctx): number => Math.max(24, cropReach(c) + 12)

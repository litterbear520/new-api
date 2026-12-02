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
import type { Item } from '../../types'
import { union } from '../scene/layout'
import { lockedIn, selectionRoots, visibleItems } from '../scene/ops'
import { rotatedBox } from '../scene/rotation'
import type { Corner, Ctx, FrameRec, MarkRec, NodeRec } from './context'
import { markAnchor } from './geometry'
import type { MarkState, Point, Rect, SelectionKind } from './types'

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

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
import type { ImageItem, Scene } from '../../types'
import { dropImages, frame, image, resizeImage } from '../canvas-model'
import {
  adjustItem,
  enclosedIds,
  groupTarget,
  lockedIn,
  moveItems,
  rotateItem,
  selectionRoots,
} from '../scene/ops'
import { resizedFromCorner, rotateVector } from '../scene/rotation'
import { settleScene } from '../scene/settle'
import type {
  Corner,
  Ctx,
  DragGesture,
  DropPlace,
  EditGesture,
  FrameRec,
  Gesture,
  MarqueeGesture,
  MoveGesture,
  NodeRec,
  Preview,
  ResizeGesture,
  RotateGesture,
  FrameDragGesture,
  Shaper,
  SizeGesture,
} from './context'
import { place } from './dom'
import { clamp } from './geometry'
import { placeBelowAll } from './place-below'
import { frameOf, handlesOf, selItem, selNode, toWorld } from './query'
import type { Point } from './types'

/*
 * Marquee selection, dragging pictures (frames make room; a drop on a
 * frame joins it, a drop outside leaves a free picture), dragging a frame
 * with its pictures, moving any other selection (texts, shapes, lines,
 * groups, frames, with what they hold) and resizing pictures from the
 * corners with the aspect ratio locked.
 *
 * A gesture that changes the scene is one edit of it: what the pointer
 * did and what the gesture noted when it began make a pure function of
 * the scene (shaper). While the pointer moves the canvas shows that
 * function applied to the newest scene, and on release the same function
 * goes to the page, so what is seen just before release is what is saved.
 */

/** The held pictures in `s`, and where each goes: kept where it is from the anchor. */
function heldIn(
  G: Pick<DragGesture, 'ids' | 'primary' | 'orig' | 'dx' | 'dy'>,
  s: Scene
): { anchor: ImageItem | null; at: Map<string, Point> } {
  const want = new Set(G.ids)
  const found = new Map<string, ImageItem>()
  for (const it of s.items) {
    if (it.kind === 'image' && want.has(it.id)) found.set(it.id, it)
  }
  const live = G.ids.flatMap((id) => found.get(id) ?? [])
  const anchor = found.get(G.primary) ?? live[0] ?? null
  const at = new Map<string, Point>()
  const o = anchor && G.orig.get(anchor.id)
  if (!anchor || !o) return { anchor: null, at }
  // The anchor stays under the pointer; the others keep their places
  // around it as the newest scene has them (one may have grown since).
  const x0 = o.x + G.dx - anchor.x
  const y0 = o.y + G.dy - anchor.y
  for (const it of live) at.set(it.id, { x: it.x + x0, y: it.y + y0 })
  return { anchor, at }
}

/** -1 for a corner on the left (top), 1 on the right (bottom). */
const sides = (corner: Corner) => ({
  sx: corner[1] === 'w' ? -1 : 1,
  sy: corner[0] === 'n' ? -1 : 1,
})

/**
 * The picture resized by a corner dragged to `p`: its width from the
 * pointer (read along its own sides when it is turned), its height from
 * its shape in `s` (it may have finished drawing in another shape since
 * the gesture began), the opposite corner `a` staying put.
 */
function resized(
  s: Scene,
  id: string,
  corner: Corner,
  a: Point,
  p: Point
): Scene {
  const it = image(s, id)
  if (!it) return s
  const ratio = it.w / it.h
  const v = rotateVector(p.x - a.x, p.y - a.y, -(it.rotation ?? 0))
  const w = clamp(Math.max(Math.abs(v.x), Math.abs(v.y) * ratio), 48, 40000)
  const sized = resizeImage(s, id, w)
  // An auto frame places it; anywhere else the corner `a` stays.
  if (frame(s, it.frameId)?.layoutMode === 'auto') return sized
  const now = image(sized, id) ?? it
  const { sx, sy } = sides(corner)
  const half = rotateVector((sx * now.w) / 2, (sy * now.h) / 2, it.rotation)
  return resizeImage(s, id, w, {
    x: a.x + half.x - now.w / 2,
    y: a.y + half.y - now.h / 2,
  })
}

/** The user's change alone; null while the gesture has changed nothing. */
function userShaper(G: EditGesture): Shaper | null {
  switch (G.type) {
    case 'drag': {
      if (!G.started) return null
      const { ids, primary, orig, dx, dy, to } = G
      const held = { ids, primary, orig, dx, dy }
      return (s) => {
        const { at } = heldIn(held, s)
        return { scene: dropImages(s, [...at.keys()], to, at), held: at }
      }
    }
    case 'fdrag': {
      if (!G.moved) return null
      const { id } = G
      const to = { x: G.ox + G.dx, y: G.oy + G.dy }
      return (s) => ({ scene: settleScene(adjustItem(s, id, to)) })
    }
    case 'move': {
      if (!G.started) return null
      const { ids, primary } = G
      const ox = G.ox + G.dx
      const oy = G.oy + G.dy
      // The pressed object stays under the pointer; the others keep their
      // places around it as the newest scene has them.
      return (s) => {
        const p = s.items.find((it) => it.id === primary)
        if (!p) return { scene: s }
        return { scene: settleScene(moveItems(s, ids, ox - p.x, oy - p.y)) }
      }
    }
    case 'resize': {
      if (!G.at) return null
      const { id, corner } = G
      const a = { x: G.ax, y: G.ay }
      const p = G.at
      return (s) => ({ scene: resized(s, id, corner, a, p) })
    }
    case 'size': {
      if (!G.moved) return null
      const { id, from, dx, dy } = G
      return (s) => {
        const it = s.items.find((x) => x.id === id)
        const keep = it?.kind === 'frame' && !!it.aspectLocked
        const box = resizedFromCorner(from, dx, dy, keep)
        return { scene: settleScene(adjustItem(s, id, box)) }
      }
    }
    case 'rotate': {
      if (G.deg === null) return null
      const { id } = G
      const rotation = G.deg || undefined
      return (s) => ({ scene: settleScene(rotateItem(s, id, rotation)) })
    }
    default:
      return null
  }
}

const isEdit = (G: Gesture): G is EditGesture =>
  G.type === 'drag' ||
  G.type === 'fdrag' ||
  G.type === 'resize' ||
  G.type === 'move' ||
  G.type === 'size' ||
  G.type === 'rotate'

/**
 * What the gesture makes of a scene: the user's change, then frames that
 * came since it began put below everything again (where addFrame puts
 * them), so that they never land on what the user moved.
 */
function shaper(G: Gesture): Shaper | null {
  if (!isEdit(G)) return null
  const user = userShaper(G)
  if (!user) return null
  const frames0 = G.frames0
  return (s): Preview => {
    const p = user(s)
    const fresh = new Set<string>()
    for (const it of s.items) {
      if (it.kind === 'frame' && !frames0.has(it.id)) fresh.add(it.id)
    }
    if (!fresh.size) return p
    return { ...p, scene: placeBelowAll(p.scene, fresh) }
  }
}

/** What the gesture holds; it ends when none of it is left. */
function holds(G: Gesture): string[] {
  switch (G.type) {
    case 'drag':
    case 'move':
      return G.ids
    case 'fdrag':
    case 'resize':
    case 'size':
    case 'rotate':
      return [G.id]
    case 'mark':
      return [G.n.id]
    default:
      return []
  }
}

function lost(G: Gesture, s: Scene): boolean {
  const want = new Set(holds(G))
  return want.size > 0 && !s.items.some((it) => want.has(it.id))
}

export function createDrag(c: Ctx) {
  const d = c.d

  function marqueeMove(G: MarqueeGesture, pt: Point) {
    if (!G.moved && Math.hypot(pt.x - G.start.x, pt.y - G.start.y) < 3) return
    G.moved = true
    const r = {
      x: Math.min(pt.x, G.start.x),
      y: Math.min(pt.y, G.start.y),
      w: Math.abs(pt.x - G.start.x),
      h: Math.abs(pt.y - G.start.y),
    }
    d.mq.style.display = ''
    place(d.mq, r)
    const a = toWorld(c, r)
    const b = toWorld(c, { x: r.x + r.w, y: r.y + r.h })
    // What the box wholly holds, turned objects by the box around them; a
    // group's member stands for the group, and what a selected frame or
    // group holds goes with it.
    const box = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }
    const base = [...G.base]
    const s = c.scene
    const hits = enclosedIds(s, box).map((id) => groupTarget(s, id, base))
    const ids = selectionRoots(s, [...new Set([...base, ...hits])])
    c.fx.setSel(ids.map((it) => it.id))
  }

  /** Reading order: frames first (in their order), then free pictures. */
  function order(id: string): number {
    const n = c.nodes.get(id)
    if (!n) return 0
    const g = frameOf(c, n)
    if (!g) return 1e6 + n.ax
    const kids = c.kids.get(g.id) ?? []
    return c.gOrder.indexOf(g.id) * 1e4 + kids.indexOf(id)
  }

  function startDrag(n: NodeRec, pt: Point, collapse: string | null) {
    const ids = [...c.sel].filter((id) => c.nodes.has(id))
    ids.sort((a, b) => order(a) - order(b))
    const orig = new Map<string, Point>()
    for (const id of ids) {
      const m = c.nodes.get(id)
      if (m) orig.set(id, { x: m.it.x, y: m.it.y })
    }
    c.G = {
      type: 'drag',
      start: pt,
      last: pt,
      ids,
      primary: n.id,
      orig,
      dx: 0,
      dy: 0,
      started: false,
      collapse,
      to: null,
      frames0: new Set(c.gOrder),
    }
  }

  function dragMove(G: DragGesture, pt: Point) {
    G.last = pt
    if (!G.started) {
      if (Math.hypot(pt.x - G.start.x, pt.y - G.start.y) < 3) return
      G.started = true
      for (const id of G.ids) c.nodes.get(id)?.el.classList.add('is-drag')
      c.hoverId = null
    }
    G.dx = (pt.x - G.start.x) / c.cam.s
    G.dy = (pt.y - G.start.y) / c.cam.s
    c.fx.reshow()
  }

  /** The frame under p, of those there when the drag began; the current one keeps a 28-unit margin. */
  function frameAt(p: Point, G: DragGesture): FrameRec | null {
    for (let i = c.gOrder.length - 1; i >= 0; i--) {
      const g = c.frames.get(c.gOrder[i])
      if (!g || !G.frames0.has(g.id)) continue
      const m = g.id === G.to?.frameId ? 28 : 0
      const inX = p.x >= g.x - m && p.x <= g.x + g.w + m
      if (inX && p.y >= g.y - m && p.y <= g.y + g.h + m) return g
    }
    return null
  }

  /**
   * The place among the frame's pictures whose slot is closest to where
   * the held picture is, worked out by dropping there: the frame lays out
   * all it holds, as on release.
   */
  function bestIndex(G: DragGesture, frameId: string): number {
    const s = c.scene
    const { anchor, at } = heldIn(G, s)
    const p = anchor && at.get(anchor.id)
    if (!anchor || !p) return 0
    // The frame, what it holds and the held pictures are all its layout reads.
    const items = s.items.filter(
      (it) => it.id === frameId || it.frameId === frameId || at.has(it.id)
    )
    const others = items.filter(
      (it) => it.kind === 'image' && it.frameId === frameId && !at.has(it.id)
    ).length
    const part: Scene = { ...s, items }
    const ids = [...at.keys()]
    let best = others
    let bd = Infinity
    for (let i = 0; i <= others; i++) {
      const to = { frameId, index: i }
      const q = image(dropImages(part, ids, to, at), anchor.id)
      if (!q) continue
      // The same size: corners are as far apart as centres.
      const dist = Math.hypot(q.x - p.x, q.y - p.y)
      if (dist < bd - 0.5) {
        bd = dist
        best = i
      }
    }
    return best
  }

  /** Where the dragged pictures would drop, for the pointer now; frames make room when it changes. */
  function aim() {
    const G = c.G
    if (G?.type !== 'drag' || !G.started) return
    const g = frameAt(toWorld(c, G.last), G)
    const to: DropPlace | null = g
      ? { frameId: g.id, index: bestIndex(G, g.id) }
      : null
    if (to?.frameId === G.to?.frameId && to?.index === G.to?.index) return
    G.to = to
    c.fx.flowing()
  }

  function startMove(id: string, pt: Point, collapse: string | null) {
    const it = c.scene.items.find((x) => x.id === id)
    if (!it) return
    d.world.classList.remove('bd-cv-flowing')
    c.G = {
      type: 'move',
      start: pt,
      last: pt,
      ids: [...c.sel],
      primary: id,
      ox: it.x,
      oy: it.y,
      dx: 0,
      dy: 0,
      started: false,
      collapse,
      frames0: new Set(c.gOrder),
    }
  }

  function moveMove(G: MoveGesture, pt: Point) {
    G.last = pt
    if (!G.started) {
      if (Math.hypot(pt.x - G.start.x, pt.y - G.start.y) < 3) return
      G.started = true
      c.hoverId = null
    }
    G.dx = (pt.x - G.start.x) / c.cam.s
    G.dy = (pt.y - G.start.y) / c.cam.s
    c.fx.reshow()
  }

  function startFrameDrag(g: FrameRec, pt: Point) {
    if (lockedIn(c.scene, g.id)) return
    d.world.classList.remove('bd-cv-flowing')
    c.G = {
      type: 'fdrag',
      id: g.id,
      start: pt,
      ox: g.it.x,
      oy: g.it.y,
      dx: 0,
      dy: 0,
      moved: false,
      frames0: new Set(c.gOrder),
    }
  }

  function frameDragMove(G: FrameDragGesture, pt: Point) {
    if (!G.moved && Math.hypot(pt.x - G.start.x, pt.y - G.start.y) < 3) {
      return
    }
    G.moved = true
    G.dx = (pt.x - G.start.x) / c.cam.s
    G.dy = (pt.y - G.start.y) / c.cam.s
    c.fx.reshow()
  }

  function startResize(corner: Corner) {
    const n = selNode(c)
    if (!n || lockedIn(c.scene, n.id)) return
    d.world.classList.remove('bd-cv-flowing')
    const { x, y, w, h, rotation } = n.it
    // The opposite corner stays, where it is drawn (turned).
    const { sx, sy } = sides(corner)
    const a = rotateVector((-sx * w) / 2, (-sy * h) / 2, rotation)
    c.G = {
      type: 'resize',
      id: n.id,
      corner,
      ax: x + w / 2 + a.x,
      ay: y + h / 2 + a.y,
      at: null,
      frames0: new Set(c.gOrder),
    }
  }

  function resizeMove(G: ResizeGesture, pt: Point) {
    G.at = toWorld(c, pt)
    c.fx.reshow()
  }

  function startSize(pt: Point) {
    const it = selItem(c)
    if (!it || it.kind === 'image' || !handlesOf(c, it).corners.length) return
    d.world.classList.remove('bd-cv-flowing')
    const { x, y, w, h, rotation } = it
    c.G = {
      type: 'size',
      id: it.id,
      start: pt,
      from: { x, y, w, h, rotation },
      dx: 0,
      dy: 0,
      moved: false,
      frames0: new Set(c.gOrder),
    }
  }

  function sizeMove(G: SizeGesture, pt: Point) {
    G.moved = true
    G.dx = (pt.x - G.start.x) / c.cam.s
    G.dy = (pt.y - G.start.y) / c.cam.s
    c.fx.reshow()
  }

  const angle = (o: Point, p: Point) => Math.atan2(p.y - o.y, p.x - o.x)

  function startRotate(pt: Point) {
    const it = selItem(c)
    if (!it || !handlesOf(c, it).rotate) return
    d.world.classList.remove('bd-cv-flowing')
    const center = { x: it.x + it.w / 2, y: it.y + it.h / 2 }
    c.G = {
      type: 'rotate',
      id: it.id,
      center,
      a0: angle(center, toWorld(c, pt)),
      r0: it.rotation ?? 0,
      deg: null,
      frames0: new Set(c.gOrder),
    }
  }

  function rotateMove(G: RotateGesture, pt: Point, snap: boolean) {
    const turn = (angle(G.center, toWorld(c, pt)) - G.a0) * (180 / Math.PI)
    let deg = G.r0 + turn
    if (snap) deg = Math.round(deg / 15) * 15
    deg = Math.round((((deg % 360) + 360) % 360) * 100) / 100
    G.deg = deg === 360 ? 0 : deg
    c.fx.reshow()
  }

  /** The gesture ended; on `keep` its change goes to the page. */
  function editEnd(G: EditGesture, keep: boolean) {
    if (G.type === 'move' && !G.started) {
      if (keep && G.collapse) c.fx.setSel([G.collapse])
      return
    }
    if (G.type === 'drag') {
      for (const id of G.ids) c.nodes.get(id)?.el.classList.remove('is-drag')
      if (!G.started) {
        if (keep && G.collapse) c.fx.setSel([G.collapse])
        return
      }
      // The pictures glide to where they land, the others back or aside.
      c.fx.flowing()
      if (keep && G.to) c.fx.settle()
      c.tbKey = ''
    }
    const shape = keep ? shaper(G) : null
    if (shape) c.fx.commit((s) => shape(s).scene)
  }

  return {
    marqueeMove,
    startDrag,
    dragMove,
    startMove,
    moveMove,
    startFrameDrag,
    frameDragMove,
    startResize,
    resizeMove,
    startSize,
    sizeMove,
    startRotate,
    rotateMove,
    aim,
    shaper,
    lost,
    editEnd,
  }
}

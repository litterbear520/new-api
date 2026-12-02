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
import type {
  CanvasGroup,
  CanvasNode,
  FrameItem,
  ImageItem,
  Scene,
} from '../../types'
import { flow, imageBox, LAY, placeBelow } from './layout'
import type { Box } from './rotation'
import { settleScene } from './settle'

/*
 * A project from before the scene (groups + nodes) as a scene, and back. The old
 * canvas worked out where unplaced frames and pictures go each time it
 * opened a project (state.ts restore, groups.ts addGroup, nodes.ts
 * addImage); this replays the same steps in the same order, so every
 * picture lands exactly where the old canvas showed it.
 */

type Slot = { frame: FrameItem; kids: ImageItem[] }

function frameOf(g: CanvasGroup, x: number, y: number): FrameItem {
  return {
    id: g.id,
    kind: 'frame',
    x,
    y,
    w: LAY.emptyW,
    h: LAY.emptyH,
    title: g.title,
    ...(g.subtitle === undefined ? {} : { subtitle: g.subtitle }),
    ...(g.platform === undefined ? {} : { platform: g.platform }),
    layoutMode: 'auto',
    origin: 'set',
  }
}

/** A stored pixel size as the old canvas read it: a missing one is 1024. */
const pixels = (v: number) => Math.max(1, Number(v) || 1024)

function imageOf(n: CanvasNode, frameId?: string, x = 0, y = 0): ImageItem {
  const natural = { w: pixels(n.w), h: pixels(n.h) }
  const { w, h } = imageBox(natural, n.dw)
  return {
    id: n.id,
    kind: 'image',
    x,
    y,
    w,
    h,
    ...(frameId === undefined ? {} : { frameId }),
    label: n.label,
    status: n.status,
    ...(n.img === undefined ? {} : { img: n.img }),
    natural,
    ...(n.dw === undefined ? {} : { sized: true }),
    meta: n.meta,
  }
}

/**
 * The legacy project's frames and pictures as one scene. Deterministic.
 * The frames come first, in their order; the pictures follow in the order
 * they were stored (made), which the planner's list and 「@」 keep, and
 * each frame's pictures take its turns in the order of its children.
 */
export function sceneFromLegacy(
  groups: CanvasGroup[],
  nodes: CanvasNode[]
): Scene {
  // A repeated picture id: the last copy wins, in the first one's place.
  const left = new Map<string, CanvasNode>()
  for (const n of nodes) left.set(n.id, n)
  const made = [...left.keys()]
  const frames = new Map<string, Slot>()
  const loose: ImageItem[] = []

  // The old canvas's contentBounds, in its order (float-exact).
  function* content(): Generator<Box> {
    for (const { frame, kids } of frames.values()) {
      const size = flow(kids)
      yield { x: frame.x, y: frame.y, w: size.w, h: size.h }
    }
    yield* loose
  }

  // Under everything so far, lined up with the first frame (groups.ts addGroup).
  const frameStart = (g: CanvasGroup): { x: number; y: number } => {
    if (g.x != null && g.y != null) return { x: g.x, y: g.y }
    return placeBelow(content(), frames.values().next().value?.frame.x)
  }

  for (const g of groups) {
    let slot = frames.get(g.id)
    if (slot) {
      // A repeated frame id updates the frame, as addGroup did.
      const placed = g.x != null && g.y != null
      const { x, y } = placed ? frameStart(g) : slot.frame
      slot.frame = frameOf(g, x, y)
    } else {
      const { x, y } = frameStart(g)
      slot = { frame: frameOf(g, x, y), kids: [] }
      frames.set(g.id, slot)
    }
    for (const id of g.children) {
      const n = left.get(id)
      if (!n) continue
      left.delete(id)
      slot.kids.push(imageOf(n, g.id))
    }
  }

  for (const n of left.values()) {
    const slot = n.groupId == null ? undefined : frames.get(n.groupId)
    if (slot) {
      slot.kids.push(imageOf(n, slot.frame.id))
      continue
    }
    const at =
      n.x != null && n.y != null ? { x: n.x, y: n.y } : placeBelow(content())
    loose.push(imageOf(n, undefined, at.x, at.y))
  }

  // A framed picture's turn goes to the next of its frame, in layout order.
  const queues = new Map<string, ImageItem[]>()
  for (const { kids } of frames.values()) {
    const queue = [...kids]
    for (const k of kids) queues.set(k.id, queue)
  }
  const free = new Map(loose.map((it) => [it.id, it]))
  const pictures = made.map((id) => queues.get(id)?.shift() ?? free.get(id))
  const items = [
    ...[...frames.values()].map((s) => s.frame),
    ...(pictures as ImageItem[]),
  ]
  return settleScene({ v: 2, background: null, items })
}

/**
 * The scene's frames and pictures in the format from before the scene, as
 * an older build reads it: each frame a group holding its pictures in
 * order, each picture with its pixel size, the width the user gave it and,
 * outside a frame, its place. Objects that format has no place for (text,
 * shapes, groups) are left out; a picture in a group stands by itself.
 */
export function legacyFromScene(scene: Scene): {
  groups: CanvasGroup[]
  nodes: CanvasNode[]
} {
  const frames = scene.items.filter(
    (it): it is FrameItem => it.kind === 'frame'
  )
  const pictures = scene.items.filter(
    (it): it is ImageItem => it.kind === 'image'
  )
  const children = new Map(frames.map((f) => [f.id, [] as string[]]))
  for (const it of pictures) children.get(it.frameId ?? '')?.push(it.id)
  const groups = frames.map((f): CanvasGroup => ({
    id: f.id,
    title: f.title ?? '',
    ...(f.subtitle === undefined ? {} : { subtitle: f.subtitle }),
    ...(f.platform === undefined ? {} : { platform: f.platform }),
    x: f.x,
    y: f.y,
    children: children.get(f.id) ?? [],
  }))
  const nodes = pictures.map((it): CanvasNode => {
    const groupId =
      it.frameId !== undefined && children.has(it.frameId) ? it.frameId : null
    return {
      id: it.id,
      groupId,
      status: it.status,
      ...(it.img === undefined ? {} : { img: it.img }),
      w: it.natural.w,
      h: it.natural.h,
      ...(it.sized ? { dw: it.w } : {}),
      ...(groupId ? {} : { x: it.x, y: it.y }),
      label: it.label,
      meta: it.meta,
    }
  })
  return { groups, nodes }
}

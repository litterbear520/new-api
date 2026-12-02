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
 * lib/scene/settle.ts's settleScene and lib/scene/layout.ts's layoutFrame
 * of the live build (my-ui 2d2946ca9), word for word; only the imports are
 * repointed. Tests lay scenes out with it to compare with this build, and
 * open what this build stored with it, as happens when the page is rolled
 * back.
 */
import { bounds, flow, imageBox } from '../lib/scene/layout'
import { rotatedBox } from '../lib/scene/rotation'
import type { FrameItem, GroupItem, ImageItem, Item, Scene } from '../types'

/**
 * The frame's children placed in rows from the frame's top-left corner, in
 * the order given, and the frame sized to hold them. A turned child is
 * placed by the upright box around it. Fixed sides keep their size.
 * Unchanged objects come back as the same objects.
 */
export function layoutFrame(
  frame: FrameItem,
  children: readonly Item[]
): { frame: FrameItem; children: Item[] } {
  const boxes = children.map(rotatedBox)
  const rows = flow(boxes)
  const placed = children.map((child, i) => {
    const x = frame.x + rows.pos[i].x + (child.x - boxes[i].x)
    const y = frame.y + rows.pos[i].y + (child.y - boxes[i].y)
    return x === child.x && y === child.y ? child : { ...child, x, y }
  })
  const w = frame.fixedWidth ? frame.w : rows.w
  const h = frame.fixedHeight ? frame.h : rows.h
  const sized = w === frame.w && h === frame.h ? frame : { ...frame, w, h }
  return { frame: sized, children: placed }
}

/** The picture count in a frame's subtitle. */
const COUNT = /\d+/

const isContainer = (it: Item): it is FrameItem | GroupItem =>
  it.kind === 'frame' || it.kind === 'group'
const isAuto = (it: Item | undefined): it is FrameItem =>
  it?.kind === 'frame' && it.layoutMode === 'auto'

/** The item with the changes, or the item itself when they change nothing. */
function patch(item: Item, changes: object): Item {
  const old = item as Record<string, unknown>
  const entries = Object.entries(changes)
  if (entries.every(([k, v]) => Object.is(old[k], v))) return item
  return { ...item, ...changes } as Item
}

/** Every container's direct members, as indexes in stacking order. */
function membersOf(items: readonly Item[]): Map<string, number[]> {
  const members = new Map<string, number[]>()
  items.forEach((it, i) => {
    if (it.frameId === undefined) return
    const list = members.get(it.frameId)
    if (list) list.push(i)
    else members.set(it.frameId, [i])
  })
  return members
}

/**
 * Each frame's pictures, in stacking order: those it holds, also inside
 * the groups and frames it holds. What a set counts and exports.
 */
export function picturesByFrame(
  items: readonly Item[]
): Map<string, ImageItem[]> {
  const byId = new Map(items.map((it) => [it.id, it]))
  const out = new Map<string, ImageItem[]>()
  for (const it of items) {
    if (it.kind !== 'image') continue
    const seen = new Set([it.id])
    for (let up = byId.get(it.frameId ?? ''); up;) {
      if (seen.has(up.id)) break
      seen.add(up.id)
      if (up.kind === 'frame') {
        const list = out.get(up.id)
        if (list) list.push(it)
        else out.set(up.id, [it])
      }
      up = byId.get(up.frameId ?? '')
    }
  }
  return out
}

/** How many containers are around the item; a frameId loop ends the count. */
function depthOf(item: Item, byId: ReadonlyMap<string, Item>): number {
  const seen = new Set([item.id])
  let n = 0
  for (let up = byId.get(item.frameId ?? ''); up;) {
    if (seen.has(up.id)) break
    seen.add(up.id)
    n++
    up = byId.get(up.frameId ?? '')
  }
  return n
}

/**
 * The scene with every value other fields decide worked out again:
 * pictures without a crop take the box of their pixel size (a picture the
 * user sized keeps its width), then containers from the innermost out: a
 * group fits around its objects, an auto frame lays them out in rows and
 * sizes itself (a fixed side keeps its size), and a frame's subtitle counts
 * its pictures. Settling twice changes nothing; a scene already settled
 * comes back as itself, unchanged objects as the same objects.
 */
export function settleScene(scene: Scene): Scene {
  const d: Item[] = [...scene.items]
  const members = membersOf(d)

  d.forEach((it, i) => {
    if (it.kind !== 'image' || it.crop) return
    d[i] = patch(it, imageBox(it.natural, it.sized ? it.w : undefined))
  })

  const byId = new Map(d.map((it) => [it.id, it]))
  const containers = d
    .flatMap((it, i) =>
      isContainer(it) ? [{ i, depth: depthOf(it, byId) }] : []
    )
    .sort((a, b) => b.depth - a.depth)

  // Moves what a container holds along with it (an auto frame placed it).
  const carry = (id: string, dx: number, dy: number, seen: Set<string>) => {
    for (const k of members.get(id) ?? []) {
      const it = d[k]
      if (seen.has(it.id)) continue
      seen.add(it.id)
      d[k] = patch(it, { x: it.x + dx, y: it.y + dy })
      carry(it.id, dx, dy, seen)
    }
  }

  for (const { i } of containers) {
    const box = d[i]
    const own = members.get(box.id) ?? []
    const kids = own.map((k) => d[k])
    if (box.kind === 'group') {
      const b = bounds(kids)
      if (b) d[i] = patch(box, { x: b.left, y: b.top, w: b.w, h: b.h })
      continue
    }
    if (!isAuto(box)) continue
    const laid = layoutFrame(box, kids)
    laid.children.forEach((c, j) => {
      const was = kids[j]
      if (c === was) return
      if (isContainer(was)) {
        carry(was.id, c.x - was.x, c.y - was.y, new Set([was.id]))
      }
      d[own[j]] = patch(was, { x: c.x, y: c.y })
    })
    d[i] = patch(box, { w: laid.frame.w, h: laid.frame.h })
  }

  const counted = d.some(
    (it) => it.kind === 'frame' && !!it.subtitle && COUNT.test(it.subtitle)
  )
  const pictures = counted ? picturesByFrame(d) : null
  d.forEach((it, i) => {
    if (it.kind !== 'frame' || !it.subtitle || !COUNT.test(it.subtitle)) return
    const n = pictures?.get(it.id)?.length ?? 0
    d[i] = patch(it, { subtitle: it.subtitle.replace(COUNT, String(n)) })
  })

  const same = d.every((it, i) => it === scene.items[i])
  return same ? scene : { ...scene, items: d }
}

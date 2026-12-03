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
import type { FrameItem, GroupItem, ImageItem, Item, Scene } from '../../types'
import { hasAdjustments } from './adjustments'
import { bounds, imageBox, layoutFrame } from './layout'

/*
 * Values the scene stores although other fields decide them: a picture's
 * box (from its pixel size, and the width the user gave it), where an auto
 * frame puts its objects and how big it is, a group's box, and the count
 * in a frame's subtitle ("5 · 淘宝"). settleScene is their one owner.
 * Merges and undo compare scenes without them (blankDerived) and settle
 * afterwards, so a frame moved in one tab and a picture finished in another
 * do not clash over positions neither of them chose.
 */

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
 * 调色 with no slider moved goes, pictures without a crop take the box of their pixel size (a picture the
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
    if (it.kind !== 'image') return
    if (it.adjustments && !hasAdjustments(it.adjustments)) {
      // Two tabs' merge or an undo can leave 调色 with no slider moved,
      // which is no 调色: no field (T-28).
      const bare: ImageItem = { ...it }
      delete bare.adjustments
      d[i] = bare
    }
    if (it.crop) return
    d[i] = patch(d[i], imageBox(it.natural, it.sized ? it.w : undefined))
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

  const at = new Map(d.map((it, i) => [it.id, i]))
  const find = (id: string) => {
    const k = at.get(id)
    return k === undefined ? undefined : d[k]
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
    const laid = layoutFrame(box, kids, find)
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

/**
 * The scene with every value settleScene works out set to one fixed value,
 * so that comparing or merging two scenes looks only at what decides them.
 * Only for comparing: settle the result before it is shown or stored.
 */
export function blankDerived(scene: Scene): Scene {
  const byId = new Map(scene.items.map((it) => [it.id, it]))
  const held = new Set(scene.items.map((it) => it.frameId))
  /** The outermost group around `it` when an auto frame places that group. */
  const placedGroup = (it: Item): Item | undefined => {
    const seen = new Set<string>()
    let top: Item | undefined
    let up = byId.get(it.frameId ?? '')
    while (up?.kind === 'group' && !seen.has(up.id)) {
      seen.add(up.id)
      top = up
      up = byId.get(up.frameId ?? '')
    }
    return isAuto(up) ? top : undefined
  }
  /** The layer that keeps a group's place in its frame (GroupItem.slot). */
  const keeperOf = (g: Item): Item | undefined => {
    const k = g.kind === 'group' && g.slot ? byId.get(g.slot.id) : undefined
    return k?.frameId === g.id ? k : undefined
  }
  let same = true
  const items = scene.items.map((it) => {
    const blank: Record<string, unknown> = {}
    const owner = byId.get(it.frameId ?? '')
    const group = placedGroup(it)
    // A manual frame keeps its place: settling moves what it holds along by
    // the distance it moves, so that distance must stay known.
    if (isAuto(owner) && (it.kind !== 'frame' || isAuto(it))) {
      blank.x = 0
      blank.y = 0
    } else if (group) {
      // Where the frame put the group is worked out; where each member sits
      // in the group is the user's: from the layer that keeps the group's
      // place (拆分图层), else from the group's box.
      const keeper = keeperOf(group)
      blank.x = it.x - (keeper ?? group).x
      blank.y = it.y - (keeper ?? group).y
    }
    if (it.kind === 'image' && !it.crop) {
      if (!it.sized) blank.w = 0
      blank.h = 0
    }
    if (isAuto(it)) {
      if (!it.fixedWidth) blank.w = 0
      if (!it.fixedHeight) blank.h = 0
    }
    if (it.kind === 'frame' && it.subtitle && COUNT.test(it.subtitle)) {
      blank.subtitle = it.subtitle.replace(COUNT, '0')
    }
    if (it.kind === 'group' && held.has(it.id)) {
      Object.assign(blank, { x: 0, y: 0, w: 0, h: 0 })
    }
    const next = patch(it, blank)
    if (next !== it) same = false
    return next
  })
  return same ? scene : { ...scene, items }
}

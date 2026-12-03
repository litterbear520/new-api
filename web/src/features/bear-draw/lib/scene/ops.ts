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
  Adjustments,
  FrameItem,
  GroupItem,
  ImageItem,
  ImageRef,
  Item,
  Rect01,
  Scene,
} from '../../types'
import { adjustmentsOf, sameAdjustments } from './adjustments'
import {
  bounds,
  croppedPlace,
  type FramePresetName,
  LAY,
  layoutFrame,
  MAX_ITEMS,
  presetSize,
} from './layout'
import { cropped, partBox, PLACED, sameLook, turnOf, WHOLE } from './look'
import { type Box, rotatedBox, rotateVector } from './rotation'

/*
 * The scene's operations, ported from the Lovart replica's studio/scene.js
 * and the object actions of its canvas.js. The replica edits the scene in
 * place; here every operation returns a new scene, keeps every object it
 * did not change, and returns the scene itself when nothing changed (the
 * canvas and the undo history compare by reference).
 */

export const textFonts = [
  'Arial',
  'Helvetica',
  'Georgia',
  'Courier New',
  'PingFang SC',
]

/** One id or several. */
export type Selection = string | readonly string[]
type Items = { items: readonly Item[] }
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
/** Fields to change; undefined removes a field. */
export type ItemChanges = Partial<DistOmit<Item, 'id' | 'kind'>>

const isContainer = (item?: Item): item is FrameItem | GroupItem =>
  item?.kind === 'frame' || item?.kind === 'group'
const idsOf = (s: Selection): readonly string[] =>
  typeof s === 'string' ? [s] : s
const find = (items: readonly Item[], id?: string) =>
  id === undefined ? undefined : items.find((it) => it.id === id)

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

/** The selected objects and everything inside them, in stacking order. */
export function withDescendants(scene: Items, selection: Selection): Item[] {
  const ids = new Set(idsOf(selection))
  if (!ids.size) return []
  const children = new Map<string, string[]>()
  for (const item of scene.items) {
    if (!item.frameId) continue
    const list = children.get(item.frameId) ?? []
    list.push(item.id)
    children.set(item.frameId, list)
  }
  // A Set visits what is added while iterating, so this reaches every level.
  for (const id of ids) for (const c of children.get(id) ?? []) ids.add(c)
  return scene.items.filter((it) => ids.has(it.id))
}

/** The selected objects that no other selected object holds. */
export function selectionRoots(scene: Items, selection: Selection): Item[] {
  const ids = new Set(idsOf(selection))
  const byId = new Map(scene.items.map((it) => [it.id, it]))
  return scene.items.filter((item) => {
    if (!ids.has(item.id)) return false
    for (
      let up = item.frameId ? byId.get(item.frameId) : undefined;
      up;
      up = up.frameId ? byId.get(up.frameId) : undefined
    ) {
      if (ids.has(up.id)) return false
    }
    return true
  })
}

/**
 * What a click on `hitId` selects: the outermost group around it, or the
 * object inside the selected group that holds it (a click into a group).
 */
export function groupTarget(
  scene: Items,
  hitId: string,
  selection: readonly string[] = []
): string {
  const byId = new Map(scene.items.map((it) => [it.id, it]))
  const selected = new Set(selection)
  let target = hitId
  for (
    let item = byId.get(hitId);
    item;
    item = item.frameId ? byId.get(item.frameId) : undefined
  ) {
    if (item.kind === 'group') target = item.id
    if (selected.has(item.id)) return target
  }
  return target
}

/**
 * The object is locked, or sits in a frame or group that is: it can be
 * selected but not moved, resized, turned, deleted or edited.
 */
export function lockedIn(scene: Items, id: string): boolean {
  const byId = new Map(scene.items.map((it) => [it.id, it]))
  const seen = new Set<string>()
  for (let it = byId.get(id); it && !seen.has(it.id);) {
    if (it.locked) return true
    seen.add(it.id)
    it = it.frameId === undefined ? undefined : byId.get(it.frameId)
  }
  return false
}

/** Objects not hidden themselves nor inside a hidden frame or group. */
export function visibleItems(scene: Items): Item[] {
  const hidden = scene.items.filter((it) => it.hidden).map((it) => it.id)
  if (!hidden.length) return [...scene.items]
  const out = new Set(withDescendants(scene, hidden))
  return scene.items.filter((it) => !out.has(it))
}

/** The item's turned box lies wholly inside `frame`. */
export function encloses(frame: Box, item: Item): boolean {
  const b = rotatedBox(item)
  return (
    b.x >= frame.x &&
    b.y >= frame.y &&
    b.x + b.w <= frame.x + frame.w &&
    b.y + b.h <= frame.y + frame.h
  )
}

/** Visible objects wholly inside a marquee box. */
export function enclosedIds(scene: Items, box: Box): string[] {
  return visibleItems(scene)
    .filter((it) => encloses(box, it))
    .map((it) => it.id)
}

/** Visible selected objects with their contents; everything when none is selected. */
export function selectedItems(scene: Items, selection: Selection): Item[] {
  const visible = visibleItems(scene)
  if (!idsOf(selection).length) return visible
  const inside = new Set(withDescendants(scene, selection))
  return visible.filter((it) => inside.has(it))
}

/** A crop inside the picture (each value 0..1, a little float slack). */
export function validCrop(box: Rect01 | null | undefined): boolean {
  if (!box) return false
  const { x, y, w, h } = box
  const slack = 1 + Number.EPSILON * 3
  return (
    [x, y, w, h].every(Number.isFinite) &&
    x >= 0 &&
    y >= 0 &&
    w > 0 &&
    h > 0 &&
    x + w <= slack &&
    y + h <= slack
  )
}

/* ------------------------------------------------------------------ */
/* A working copy: a plain list edited in place, then compared         */
/* ------------------------------------------------------------------ */

type Draft = Item[]

/** The item with the changes, or the item itself when they change nothing. */
function patch(item: Item, changes: object): Item {
  const old = item as Record<string, unknown>
  const entries = Object.entries(changes)
  if (entries.every(([k, v]) => Object.is(old[k], v))) return item
  const next: Record<string, unknown> = { ...old, ...changes }
  for (const [k, v] of entries) if (v === undefined) delete next[k]
  return next as Item
}

function put(d: Draft, id: string, changes: object) {
  const i = d.findIndex((it) => it.id === id)
  if (i >= 0) d[i] = patch(d[i], changes)
}

/**
 * The items with each of `joined` above what holds it: one that lies below
 * its frame or group goes up to just above it (its own members with it),
 * the rest keep their order. The stacking order is what the canvas paints,
 * so a frame never covers what was just put in it. Members of a frameId
 * loop stay last.
 */
function membersAbove(
  items: readonly Item[],
  joined: ReadonlySet<string>
): readonly Item[] {
  const ids = new Set(items.map((it) => it.id))
  const out: Item[] = []
  const placed = new Set<string>()
  const waiting = new Map<string, Item[]>()
  const place = (it: Item) => {
    out.push(it)
    placed.add(it.id)
    const kids = waiting.get(it.id)
    if (!kids) return
    waiting.delete(it.id)
    for (const k of kids) place(k)
  }
  for (const it of items) {
    const owner = it.frameId
    const lifts = joined.has(it.id) && owner !== undefined && ids.has(owner)
    if (lifts && !placed.has(owner)) {
      const list = waiting.get(owner)
      if (list) list.push(it)
      else waiting.set(owner, [it])
    } else {
      place(it)
    }
  }
  if (out.length === items.length) return out
  return [...out, ...items.filter((it) => !placed.has(it.id))]
}

/**
 * The edited list as the scene, the scene itself when nothing changed.
 * Objects this edit put in a frame or group, and what they hold, go up
 * above it (membersAbove), except in a restack (`lift` false). Members
 * the user stacked below their frame earlier stay there.
 */
function finish(scene: Scene, edited: readonly Item[], lift = true): Scene {
  const was = new Map(scene.items.map((it) => [it.id, it]))
  const joined = edited.filter((it) => {
    const old = was.get(it.id)
    return it.frameId !== undefined && (!old || old.frameId !== it.frameId)
  })
  const lifted = new Set(
    withDescendants(
      { items: edited },
      joined.map((it) => it.id)
    ).map((it) => it.id)
  )
  const d = lift && lifted.size ? membersAbove(edited, lifted) : edited
  const same =
    d.length === scene.items.length && d.every((it, i) => it === scene.items[i])
  return same ? scene : { ...scene, items: [...d] }
}

/** Moves an object, and a container's contents with it. */
function translate(d: Draft, id: string, dx: number, dy: number) {
  if (!dx && !dy) return
  const item = find(d, id)
  if (!item) return
  const list = isContainer(item) ? withDescendants({ items: d }, id) : [item]
  for (const it of list) put(d, it.id, { x: it.x + dx, y: it.y + dy })
}

function arrange(d: Draft, frame: FrameItem) {
  const kids = d.filter((it) => it.frameId === frame.id)
  const laid = layoutFrame(frame, kids, (id) => find(d, id))
  laid.children.forEach((c, i) => {
    const was = kids[i]
    if (c === was) return
    translate(d, was.id, c.x - was.x, c.y - was.y)
    // Exact slot: translating by the difference can be off by a float ulp.
    put(d, was.id, { x: c.x, y: c.y })
  })
  put(d, frame.id, { w: laid.frame.w, h: laid.frame.h })
}

/**
 * After a change inside container `id`: a group fits its contents again
 * (an empty one is removed), an auto frame lays them out again, and so on
 * up to the top.
 */
function refresh(d: Draft, id?: string) {
  while (id) {
    const box = find(d, id)
    if (!box) return
    const kids = d.filter((it) => it.frameId === box.id)
    if (box.kind === 'group') {
      const b = bounds(kids)
      if (b) put(d, box.id, { x: b.left, y: b.top, w: b.w, h: b.h })
      else d.splice(d.indexOf(box), 1)
    }
    if (box.kind === 'frame' && box.layoutMode === 'auto') arrange(d, box)
    id = box.frameId
  }
}

/** Gives a loose object to the topmost visible frame that holds it. */
function assignIn(d: Draft, id: string) {
  const item = find(d, id)
  if (!item || isContainer(item)) return
  const owner = find(d, item.frameId)
  if (owner?.kind === 'group') return
  if (owner?.kind === 'frame' && encloses(owner, item)) return
  // A locked frame takes nothing in.
  const frame = visibleItems({ items: d })
    .reverse()
    .find(
      (f) =>
        f.kind === 'frame' && encloses(f, item) && !lockedIn({ items: d }, f.id)
    )
  put(d, id, { frameId: frame?.id })
}

/* ------------------------------------------------------------------ */
/* Frames and groups                                                   */
/* ------------------------------------------------------------------ */

/**
 * Puts two or more visible, unlocked objects into a new frame or group
 * with id `id`, in front of the lowest of them. A frame lays them out in
 * rows (auto layout) with its first row where the objects began.
 */
export function createContainer(
  scene: Scene,
  selection: Selection,
  kind: 'frame' | 'group',
  id: string
): Scene {
  const roots = selectionRoots(scene, selection)
  const visible = new Set(visibleItems(scene))
  const b = bounds(roots)
  if (
    !b ||
    roots.length < 2 ||
    roots.some((it) => lockedIn(scene, it.id) || !visible.has(it)) ||
    scene.items.length >= MAX_ITEMS ||
    find(scene.items, id)
  ) {
    return scene
  }
  const parents = new Set(roots.map((it) => it.frameId))
  const frameId = parents.size === 1 ? roots[0].frameId : undefined
  const base = {
    id,
    x: b.left,
    y: b.top,
    w: b.w,
    h: b.h,
    ...(frameId ? { frameId } : {}),
  }
  const box: FrameItem | GroupItem =
    kind === 'frame'
      ? layoutFrame(
          {
            ...base,
            kind,
            x: b.left - LAY.pad,
            y: b.top - LAY.pad,
            layoutMode: 'auto',
            origin: 'user',
          },
          roots,
          (k) => find(scene.items, k)
        ).frame
      : { ...base, kind }
  if (box.w > 32768 || box.h > 32768) return scene
  if (Math.abs(box.x) > 1e6 || Math.abs(box.y) > 1e6) return scene
  const d: Draft = [...scene.items]
  const first = d.findIndex((it) => roots.includes(it))
  d.splice(first, 0, box)
  for (const it of roots) put(d, it.id, { frameId: id })
  const made = find(d, id)
  if (made?.kind === 'frame') arrange(d, made)
  for (const p of parents) refresh(d, p)
  return finish(scene, d)
}

/** Releases a group's objects into its own parent, where they are. */
export function ungroup(scene: Scene, id: string): Scene {
  const group = find(scene.items, id)
  if (group?.kind !== 'group' || lockedIn(scene, id)) return scene
  const d: Draft = scene.items
    .filter((it) => it !== group)
    .map((it) =>
      it.frameId === id ? patch(it, { frameId: group.frameId }) : it
    )
  refresh(d, group.frameId)
  return finish(scene, d)
}

/** Auto: the frame lays out its objects and sizes itself. Manual: free. */
export function setFrameLayout(
  scene: Scene,
  id: string,
  mode: 'auto' | 'manual'
): Scene {
  if (find(scene.items, id)?.kind !== 'frame' || lockedIn(scene, id)) {
    return scene
  }
  const d: Draft = [...scene.items]
  put(d, id, { layoutMode: mode })
  refresh(d, id)
  return finish(scene, d)
}

/**
 * Gives a loose object to the topmost visible frame that wholly holds it,
 * or takes it out of a frame it has left. Group members stay put.
 */
export function assignFrame(scene: Scene, id: string): Scene {
  const d: Draft = [...scene.items]
  assignIn(d, id)
  refresh(d, find(d, id)?.frameId)
  return finish(scene, d)
}

/**
 * Adds an object on top; a frame goes to the bottom instead and takes in
 * the loose objects it wholly covers.
 */
export function insertItem(scene: Scene, item: Item): Scene {
  if (scene.items.length >= MAX_ITEMS || find(scene.items, item.id)) {
    return scene
  }
  const d: Draft = [...scene.items]
  if (item.kind === 'frame') {
    d.unshift(item)
    for (const it of d.slice(1)) {
      if (!isContainer(it) && !it.frameId && encloses(item, it)) {
        put(d, it.id, { frameId: item.id })
      }
    }
    refresh(d, item.id)
  } else {
    d.push(item)
    assignIn(d, item.id)
    refresh(d, find(d, item.id)?.frameId)
  }
  return finish(scene, d)
}

/**
 * Changes an object. Moving a container moves its contents; resizing a
 * group scales them. A picture given a size keeps it when its pixels
 * arrive at another size (`sized`). A loose object changes frame when it
 * moves wholly into or out of one; one resized in an auto frame stays and
 * the frame lays it out again. The layer that keeps a split picture's
 * place there (keepsPlace) does not move. The containers around it
 * follow. A locked object, or one in something locked, stays as it is:
 * every gesture and field commits through here on the newest scene,
 * where another tab may have locked it since the gesture began.
 */
export function adjustItem(
  scene: Scene,
  id: string,
  given: ItemChanges
): Scene {
  return changeItem(scene, id, given, true)
}

/**
 * The layer keeps its group's place in an auto frame (GroupItem.slot):
 * the frame lays the group out by where it is.
 */
function keepsPlace(scene: Items, item: Item): boolean {
  const g = find(scene.items, item.frameId)
  return g?.kind === 'group' && g.slot?.id === item.id && autoOwner(scene, g)
}

/** adjustItem; `regroup`: a loose object moved changes frame. */
function changeItem(
  scene: Scene,
  id: string,
  given: ItemChanges,
  regroup: boolean
): Scene {
  const item = find(scene.items, id)
  if (!item || lockedIn(scene, id)) return scene
  const resized =
    (given.w !== undefined && given.w !== item.w) ||
    (given.h !== undefined && given.h !== item.h)
  const asked =
    item.kind === 'image' && resized ? { sized: true, ...given } : given
  // The frame puts it back, and the other layers with it: it stays.
  const changes = keepsPlace(scene, item)
    ? { ...asked, x: item.x, y: item.y }
    : asked
  const d: Draft = [...scene.items]
  const dx = (changes.x ?? item.x) - item.x
  const dy = (changes.y ?? item.y) - item.y
  if (isContainer(item)) {
    translate(d, id, dx, dy)
    if (item.kind === 'group' && (changes.w != null || changes.h != null)) {
      const sx = (changes.w ?? item.w) / item.w
      const sy = (changes.h ?? item.h) / item.h
      const ox = item.x + dx
      const oy = item.y + dy
      for (const c of withDescendants({ items: d }, id)) {
        if (c.id === id) continue
        const w = Math.max(1, c.w * sx)
        // A picture keeps its shape, the width following the group: one
        // without a crop through settling, a cropped one (which settling
        // leaves as it is) here, the shape of its part.
        const h =
          c.kind === 'image' && c.crop
            ? partBox(c.natural, c.crop, w).h
            : Math.max(1, c.h * sy)
        put(d, c.id, {
          x: ox + (c.x - ox) * sx,
          y: oy + (c.y - oy) * sy,
          w,
          h,
          ...(c.kind === 'image' ? { sized: true } : {}),
        })
      }
    }
  }
  put(d, id, changes)
  const owner = find(d, item.frameId)
  const auto = owner?.kind === 'frame' && owner.layoutMode === 'auto'
  if (regroup && (dx || dy || !auto)) assignIn(d, id)
  const now = find(d, id)
  if (now?.kind === 'frame' && now.layoutMode === 'auto') arrange(d, now)
  const parent = find(d, id)?.frameId
  if (parent !== item.frameId) refresh(d, item.frameId)
  refresh(d, parent)
  return finish(scene, d)
}

/**
 * Deletes an object. A frame's objects stay on the canvas (they move up to
 * the frame's parent); a group goes with everything in it. Locked objects
 * stay.
 */
export function removeItem(scene: Scene, id: string): Scene {
  const item = find(scene.items, id)
  if (!item || lockedIn(scene, id)) return scene
  if (item.kind === 'group') return removeWithContents(scene, id)
  const d: Draft = scene.items
    .filter((it) => it !== item)
    .map((it) =>
      it.frameId === id ? patch(it, { frameId: item.frameId }) : it
    )
  refresh(d, item.frameId)
  return finish(scene, d)
}

/** Deletes an object with everything inside it (「删除画框及内容」). */
export function removeWithContents(scene: Scene, id: string): Scene {
  const item = find(scene.items, id)
  if (!item || lockedIn(scene, id)) return scene
  const gone = new Set(withDescendants(scene, id))
  const d: Draft = scene.items.filter((it) => !gone.has(it))
  refresh(d, item.frameId)
  return finish(scene, d)
}

/* ------------------------------------------------------------------ */
/* A picture's look (look.ts)                                          */
/* ------------------------------------------------------------------ */

/**
 * Crops a finished picture to `region` of what it shows (look.ts
 * cropped). `seen` is the picture the region was drawn on: when the
 * newest one shows something else (another file, crop or mirroring),
 * nothing changes, and nor does it for a locked picture. The picture
 * stays in the frame or group it is in, even where its part now lies
 * outside it.
 */
export function cropImage(
  scene: Scene,
  id: string,
  region: Rect01,
  seen: ImageItem
): Scene {
  const it = find(scene.items, id)
  if (it?.kind !== 'image' || it.status !== 'ready') return scene
  if (!sameLook(it, seen, PLACED)) return scene
  return changeItem(scene, id, cropped(it, region), false)
}

/**
 * Turns or mirrors a picture (any degrees, kept as 0..360); locked ones
 * stay. Like a crop, it stays in the frame or group it is in.
 */
export function turnImage(
  scene: Scene,
  id: string,
  turn: { rotation?: number; flipX?: boolean; flipY?: boolean }
): Scene {
  const it = find(scene.items, id)
  if (it?.kind !== 'image') return scene
  const changes: Partial<Pick<ImageItem, 'rotation' | 'flipX' | 'flipY'>> = {}
  if ('rotation' in turn) changes.rotation = turnOf(turn.rotation) || undefined
  if ('flipX' in turn) changes.flipX = turn.flipX || undefined
  if ('flipY' in turn) changes.flipY = turn.flipY || undefined
  return changeItem(scene, id, changes, false)
}

/**
 * Turns an object with the rotation handle; like 旋转翻转, it stays in the
 * frame or group it is in. Locked ones stay.
 */
export function rotateItem(
  scene: Scene,
  id: string,
  rotation: number | undefined
): Scene {
  return changeItem(scene, id, { rotation }, false)
}

/**
 * 调色 of a finished picture (T-25 … T-28): the settings kept as stored
 * (scene/adjustments.ts), none as no field. The same settings again change
 * nothing; a locked picture stays, and the picture stays where it belongs.
 */
export function adjustImage(
  scene: Scene,
  id: string,
  settings: Adjustments | undefined
): Scene {
  const it = find(scene.items, id)
  if (it?.kind !== 'image' || it.status !== 'ready') return scene
  const adjustments = adjustmentsOf(settings)
  if (sameAdjustments(it.adjustments, adjustments)) return scene
  return changeItem(scene, id, { adjustments }, false)
}

/* ------------------------------------------------------------------ */
/* Canvas actions                                                      */
/* ------------------------------------------------------------------ */

/**
 * The selection a move or restack acts on: visible, outermost, and not
 * locked itself nor inside anything locked.
 */
function movable(scene: Scene, selection: Selection): Item[] {
  const visible = new Set(visibleItems(scene))
  const ids = idsOf(selection).filter((id) => {
    const it = find(scene.items, id)
    return it && visible.has(it) && !lockedIn(scene, id)
  })
  return selectionRoots(scene, ids)
}

/** Moves the selection by dx, dy with everything inside it; locked objects stay. */
export function moveItems(
  scene: Scene,
  selection: Selection,
  dx: number,
  dy: number
): Scene {
  if (!dx && !dy) return scene
  let next = scene
  // From where each was: moving one out of an auto frame lays the others
  // out again before they move.
  for (const root of movable(scene, selection)) {
    next = adjustItem(next, root.id, { x: root.x + dx, y: root.y + dy })
  }
  return next
}

type Restack = (rest: Item[], moving: Item[], scene: Scene) => Item[] | null

/** Restacks the selection together with everything inside it. */
function restack(scene: Scene, selection: Selection, place: Restack): Scene {
  const roots = movable(scene, selection).map((it) => it.id)
  const moving = withDescendants(scene, roots)
  if (!moving.length) return scene
  const set = new Set(moving)
  const rest = scene.items.filter((it) => !set.has(it))
  const order = place(rest, moving, scene)
  return order ? finish(scene, order, false) : scene
}

export const bringToFront = (scene: Scene, selection: Selection) =>
  restack(scene, selection, (rest, moving) => [...rest, ...moving])

export const sendToBack = (scene: Scene, selection: Selection) =>
  restack(scene, selection, (rest, moving) => [...moving, ...rest])

/** One step up: just above the object right above the selection's top. */
export const bringForward = (scene: Scene, selection: Selection) =>
  restack(scene, selection, (rest, moving, s) => {
    const set = new Set(moving)
    const top = s.items.indexOf(moving.at(-1) ?? moving[0])
    const above = s.items.slice(top + 1).find((it) => !set.has(it))
    if (!above) return null
    const at = rest.indexOf(above) + 1
    return [...rest.slice(0, at), ...moving, ...rest.slice(at)]
  })

/** One step down: just below the object right below the selection's bottom. */
export const sendBackward = (scene: Scene, selection: Selection) =>
  restack(scene, selection, (rest, moving, s) => {
    const set = new Set(moving)
    const bottom = s.items.indexOf(moving[0])
    const below = s.items
      .slice(0, bottom)
      .reverse()
      .find((it) => !set.has(it))
    if (!below) return null
    const at = rest.indexOf(below)
    return [...rest.slice(0, at), ...moving, ...rest.slice(at)]
  })

/**
 * Copies the selection with everything inside it, 25 right and down, on
 * top (see insertCopies).
 */
export function duplicate(
  scene: Scene,
  selection: Selection,
  newId: (oldId: string) => string
): Scene {
  const roots = selectionRoots(scene, selection).map((it) => it.id)
  return insertCopies(scene, withDescendants(scene, roots), 25, 25, newId, true)
}

/**
 * Puts copies of `list` (objects with everything inside them, as
 * withDescendants gives them) on top, moved by dx, dy and named by
 * `newId(oldId)`. A copy inside a copied container stays inside its copy.
 * `keepParents`: each other copy stays in the frame or group its original
 * is in (a duplicate); otherwise it goes into the frame it lands wholly
 * inside (a paste). Only finished pictures are copied: a copy of one still
 * drawing would never finish, and one of a failed or stopped picture
 * could not be drawn again (重试 finds no drawing under its new id). A
 * taken or repeated name, or going past MAX_ITEMS, copies nothing.
 */
export function insertCopies(
  scene: Scene,
  list: readonly Item[],
  dx: number,
  dy: number,
  newId: (oldId: string) => string,
  keepParents: boolean
): Scene {
  const items = list.filter(
    (it) => it.kind !== 'image' || it.status === 'ready'
  )
  if (!items.length || scene.items.length + items.length > MAX_ITEMS) {
    return scene
  }
  const ids = new Map(items.map((it) => [it.id, newId(it.id)]))
  const fresh = new Set(ids.values())
  if (
    fresh.size !== items.length ||
    scene.items.some((it) => fresh.has(it.id))
  ) {
    return scene
  }
  const present = new Set(scene.items.map((it) => it.id))
  const copies = items.map((it) => {
    const own = it.frameId && ids.get(it.frameId)
    const kept = keepParents && it.frameId && present.has(it.frameId)
    // A split picture's group keeps its place by its background layer:
    // the copy's, not the original's.
    const back = it.kind === 'group' && it.slot && ids.get(it.slot.id)
    return patch(it, {
      id: ids.get(it.id),
      x: it.x + dx,
      y: it.y + dy,
      frameId: own || (kept ? it.frameId : undefined),
      ...(it.kind === 'group' && it.slot
        ? { slot: back ? { ...it.slot, id: back } : undefined }
        : {}),
    })
  })
  const d: Draft = [...scene.items, ...copies]
  if (!keepParents) {
    for (const it of copies) if (!it.frameId) assignIn(d, it.id)
  }
  const parents = new Set(copies.map((it) => find(d, it.id)?.frameId))
  for (const p of parents) refresh(d, p)
  return finish(scene, d)
}

/**
 * Deletes the selection; locked objects stay. A group goes with
 * everything in it; a frame does when `withContents(frame)` says so, and
 * otherwise leaves its objects on the canvas.
 */
export function removeObjects(
  scene: Scene,
  selection: Selection,
  withContents: (frame: FrameItem) => boolean
): Scene {
  let next = scene
  for (const it of selectionRoots(scene, selection)) {
    next =
      it.kind === 'frame' && withContents(it)
        ? removeWithContents(next, it.id)
        : removeItem(next, it.id)
  }
  return next
}

function setFlag(
  scene: Scene,
  selection: Selection,
  key: 'locked' | 'hidden',
  on: boolean
): Scene {
  const d: Draft = [...scene.items]
  for (const id of idsOf(selection)) put(d, id, { [key]: on || undefined })
  return finish(scene, d)
}

/** Locked objects can be selected but not moved, restacked or deleted. */
export const setLocked = (scene: Scene, selection: Selection, on: boolean) =>
  setFlag(scene, selection, 'locked', on)

/** Hiding a frame or group hides everything inside it. */
export const setHidden = (scene: Scene, selection: Selection, on: boolean) =>
  setFlag(scene, selection, 'hidden', on)

/* ------------------------------------------------------------------ */
/* Frame size controls (the replica's frame-layout.js, without the UI) */
/* ------------------------------------------------------------------ */

const frameOf = (scene: Scene, id: string) => {
  const it = find(scene.items, id)
  return it?.kind === 'frame' ? it : undefined
}

/** Sizes a frame to a preset and fixes both sides; no name clears the preset. */
export function applyFramePreset(
  scene: Scene,
  id: string,
  name?: FramePresetName
): Scene {
  const frame = frameOf(scene, id)
  if (!frame) return scene
  if (!name) return adjustItem(scene, id, { layoutPreset: undefined })
  const { w, h } = presetSize(name, frame.w)
  return adjustItem(scene, id, {
    w,
    h,
    fixedWidth: true,
    fixedHeight: true,
    layoutPreset: name,
  })
}

/**
 * Types a width or height (1..32768) and fixes that side. With the aspect
 * locked the other side follows and both are fixed; a size that would push
 * it out of range changes nothing.
 */
export function setFrameSize(
  scene: Scene,
  id: string,
  axis: 'w' | 'h',
  size: number
): Scene {
  const frame = frameOf(scene, id)
  if (!frame || !Number.isFinite(size) || size < 1 || size > 32768) {
    return scene
  }
  const value = Math.round(size)
  const preset = frame.aspectLocked ? frame.layoutPreset : undefined
  if (!frame.aspectLocked) {
    return adjustItem(
      scene,
      id,
      axis === 'w'
        ? { w: value, fixedWidth: true, layoutPreset: preset }
        : { h: value, fixedHeight: true, layoutPreset: preset }
    )
  }
  const other =
    axis === 'w'
      ? Math.round((frame.h * size) / frame.w)
      : Math.round((frame.w * size) / frame.h)
  if (other < 1 || other > 32768) return scene
  return adjustItem(scene, id, {
    w: axis === 'w' ? value : other,
    h: axis === 'w' ? other : value,
    fixedWidth: true,
    fixedHeight: true,
    layoutPreset: preset,
  })
}

/** 「适应内容」 (fixed false) or 「固定」 for one side; unlocks the aspect. */
export function setFrameFit(
  scene: Scene,
  id: string,
  axis: 'w' | 'h',
  fixed: boolean
): Scene {
  if (!frameOf(scene, id)) return scene
  const on = fixed || undefined
  const side = axis === 'w' ? { fixedWidth: on } : { fixedHeight: on }
  return adjustItem(scene, id, {
    ...side,
    aspectLocked: undefined,
    layoutPreset: undefined,
  })
}

/** An auto frame can lock its aspect only with both sides fixed. */
export function setAspectLocked(scene: Scene, id: string, on: boolean): Scene {
  const frame = frameOf(scene, id)
  if (!frame) return scene
  const auto = frame.layoutMode === 'auto'
  if (on && auto && !(frame.fixedWidth && frame.fixedHeight)) return scene
  return adjustItem(scene, id, { aspectLocked: on || undefined })
}

/* ------------------------------------------------------------------ */
/* 拆分图层 and 合并图层 (M-30, M-33, M-34)                              */
/* ------------------------------------------------------------------ */

/** The object is hidden, or sits in a frame or group that is. */
export function hiddenIn(scene: Items, id: string): boolean {
  const byId = new Map(scene.items.map((it) => [it.id, it]))
  const seen = new Set<string>()
  for (let it = byId.get(id); it && !seen.has(it.id);) {
    if (it.hidden) return true
    seen.add(it.id)
    it = it.frameId === undefined ? undefined : byId.get(it.frameId)
  }
  return false
}

/**
 * A layer of a split picture: its stored file and where it is in the
 * picture unturned (0..1 of its box as cropped and mirrored).
 */
export type SplitPart = {
  id: string
  label: string
  img: ImageRef
  part: Rect01
  /** A subject, with clear pixels around it (not the background). */
  cutout: boolean
}

/** Why a picture cannot give way to its layers now. */
export type SplitProblem = 'changed' | 'locked' | 'hidden' | 'full'

/**
 * Why the picture `id` cannot give way to `count` layers now, or null when
 * it can: it is gone, not drawn, or no longer looks as it did when it was
 * split (`seen`); it is locked or hidden (itself or what holds it); or the
 * canvas would go past MAX_ITEMS (the picture's own place counts, and in
 * an auto frame the group the layers go into).
 */
export function splitProblem(
  scene: Scene,
  id: string,
  seen: ImageItem,
  count: number
): SplitProblem | null {
  const item = find(scene.items, id)
  if (item?.kind !== 'image' || item.status !== 'ready' || !item.img) {
    return 'changed'
  }
  if (!sameLook(item, seen)) return 'changed'
  if (lockedIn(scene, id)) return 'locked'
  if (hiddenIn(scene, id)) return 'hidden'
  const added = count + (autoOwner(scene, item) ? 1 : 0) - 1
  return scene.items.length + added > MAX_ITEMS ? 'full' : null
}

const autoOwner = (scene: Items, item: Item) => {
  const owner = find(scene.items, item.frameId)
  return owner?.kind === 'frame' && owner.layoutMode === 'auto'
}

/**
 * Where a box `b` standing where the picture shows sits in the place the
 * picture takes in an auto frame (a cropped one's: layout.ts
 * croppedPlace), as parts of that place.
 */
function slotOf(item: ImageItem, crop: Rect01, b: Box): Rect01 {
  const place = croppedPlace({ ...item, crop })
  const left = item.x - place.dx
  const top = item.y - place.dy
  const x = Math.min(1, Math.max(0, (b.x - left) / place.w))
  const y = Math.min(1, Math.max(0, (b.y - top) / place.h))
  return {
    x,
    y,
    w: Math.min(1 - x, b.w / place.w),
    h: Math.min(1 - y, b.h / place.h),
  }
}

/**
 * The picture `id` becomes its layers, the first lowest, in its place in
 * the stacking order. Each layer is its part of the picture's box, turned
 * with it about the picture's centre, and keeps the size it is given
 * (sized), so that laid over each other they cover the picture. In an
 * auto frame they go into a new group `groupId` whose first layer (the
 * background) keeps the picture's place there (a cropped picture's whole
 * file's: slot), so that the frame does not lay them out one by one,
 * nothing else in it moves, and the other layers move freely. Nothing
 * changes while splitProblem finds one.
 */
export function splitImage(
  scene: Scene,
  id: string,
  seen: ImageItem,
  parts: readonly SplitPart[],
  groupId: string
): Scene {
  const item = find(scene.items, id)
  if (item?.kind !== 'image' || !parts.length) return scene
  if (splitProblem(scene, id, seen, parts.length)) return scene
  const taken = new Set(scene.items.map((it) => it.id))
  if ([groupId, ...parts.map((p) => p.id)].some((k) => taken.has(k))) {
    return scene
  }
  const grouped = autoOwner(scene, item)
  const frameId = grouped ? groupId : item.frameId
  const rotation = turnOf(item.rotation)
  const layers: ImageItem[] = parts.map((p) => {
    const w = Math.max(1, p.part.w * item.w)
    const h = Math.max(1, p.part.h * item.h)
    // From the picture's centre to the part's, turned with the picture.
    const v = rotateVector(
      (p.part.x + p.part.w / 2 - 0.5) * item.w,
      (p.part.y + p.part.h / 2 - 0.5) * item.h,
      rotation
    )
    return {
      kind: 'image',
      id: p.id,
      label: p.label,
      status: 'ready',
      img: p.img,
      natural: { w: p.img.w, h: p.img.h },
      sized: true,
      x: item.x + item.w / 2 + v.x - w / 2,
      y: item.y + item.h / 2 + v.y - h / 2,
      w,
      h,
      meta: p.cutout ? { cutout: true } : {},
      ...(rotation ? { rotation } : {}),
      ...(frameId ? { frameId } : {}),
    }
  })
  const group: GroupItem[] = []
  const b = grouped ? bounds(layers) : null
  const [back] = layers
  if (b) {
    const crop = item.crop ?? WHOLE
    group.push({
      kind: 'group',
      id: groupId,
      x: b.left,
      y: b.top,
      w: b.w,
      h: b.h,
      ...(item.frameId ? { frameId: item.frameId } : {}),
      slot: { id: back.id, ...slotOf(item, crop, rotatedBox(back)) },
    })
  }
  const d: Draft = scene.items.flatMap((it) =>
    it === item ? [...group, ...layers] : [it]
  )
  refresh(d, frameId)
  return finish(scene, d)
}

/** Why the selection cannot be merged into one picture. */
export type MergeProblem = 'few' | 'frame' | 'not-drawn' | 'locked'

/** What 合并图层 makes of a selection (mergePlan). */
export type MergePlan = {
  /** The objects selected that nothing else selected holds. */
  roots: readonly string[]
  /** What gives way: those and everything in them, as they are now. */
  gone: readonly Item[]
  /** What is drawn into the picture: the visible ones, in stacking order. */
  drawn: readonly Item[]
  /** The nearest frame or group holding all of them, where it goes. */
  frameId?: string
}

/** The frames and groups around `it`, the nearest first. */
function holders(byId: ReadonlyMap<string, Item>, it: Item): string[] {
  const out: string[] = []
  for (
    let up = it.frameId === undefined ? undefined : byId.get(it.frameId);
    up && !out.includes(up.id);
    up = up.frameId === undefined ? undefined : byId.get(up.frameId)
  ) {
    out.push(up.id)
  }
  return out
}

/**
 * 合并图层 of the selection, the one place that decides it: the objects
 * selected, a group counting once with all it holds (also when some of
 * its members are selected too). Not when that holds a frame, fewer than
 * two visible objects, a picture not drawn yet, or anything locked (also
 * hidden ones: they would go with it).
 */
export function mergePlan(
  scene: Scene,
  selection: Selection
): MergePlan | MergeProblem {
  const roots = selectionRoots(scene, selection)
  const gone = withDescendants(
    scene,
    roots.map((it) => it.id)
  )
  if (gone.some((it) => it.kind === 'frame')) return 'frame'
  const visible = new Set(visibleItems(scene))
  const drawn = gone.filter((it) => it.kind !== 'group' && visible.has(it))
  if (drawn.length < 2) return 'few'
  const ready = (it: Item) =>
    it.kind !== 'image' || (it.status === 'ready' && !!it.img)
  if (!drawn.every(ready)) return 'not-drawn'
  if (gone.some((it) => lockedIn(scene, it.id))) return 'locked'
  const byId = new Map(scene.items.map((it) => [it.id, it]))
  const [first, ...rest] = roots.map((it) => holders(byId, it))
  const frameId = first?.find((k) => rest.every((up) => up.includes(k)))
  return {
    roots: roots.map((it) => it.id),
    gone,
    drawn,
    ...(frameId ? { frameId } : {}),
  }
}

/**
 * 合并图层: what `plan` found gives way to `merged`, put where the
 * highest of it was in the stacking order, in plan.frameId. A group it
 * leaves empty goes; one it leaves holding one object lets it out
 * (ungroup). Nothing changes when any of it changed or went since, or
 * the selection merges otherwise now.
 */
export function mergeItems(
  scene: Scene,
  plan: MergePlan,
  merged: ImageItem
): Scene {
  if (find(scene.items, merged.id)) return scene
  const now = mergePlan(scene, plan.roots)
  if (
    typeof now === 'string' ||
    now.frameId !== plan.frameId ||
    now.gone.length !== plan.gone.length ||
    now.gone.some((it, i) => it !== plan.gone[i])
  ) {
    return scene
  }
  const gone = new Set(plan.gone)
  const top = plan.gone.at(-1)
  const placed: Item = {
    ...merged,
    ...(plan.frameId ? { frameId: plan.frameId } : {}),
  }
  const d: Draft = scene.items.flatMap((it) => {
    if (it === top) return [placed]
    return gone.has(it) ? [] : [it]
  })
  // The frames and groups around what went, the innermost first.
  const byId = new Map(scene.items.map((it) => [it.id, it]))
  const depth = (id: string) => {
    const it = byId.get(id)
    return it ? holders(byId, it).length : 0
  }
  const around = [
    ...new Set(
      plan.roots.flatMap((id) => {
        const it = byId.get(id)
        return it ? holders(byId, it) : []
      })
    ),
  ].sort((a, b) => depth(b) - depth(a))
  for (const id of around) {
    const g = find(d, id)
    if (g?.kind !== 'group') continue
    const kids = d.filter((it) => it.frameId === id)
    if (kids.length > 1) continue
    d.splice(d.indexOf(g), 1)
    for (const k of kids) put(d, k.id, { frameId: g.frameId })
  }
  for (const id of around) refresh(d, id)
  refresh(d, plan.frameId)
  return finish(scene, d)
}

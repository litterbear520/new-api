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
import type { Item, Scene } from '../../types'
import { imageBox, MAX_ITEMS } from './layout'

/*
 * A scene read back from browser storage, made safe for the operations:
 * an older build, another tab or a newer build may have written it, or it
 * was damaged. The operations walk frameId upwards without a limit, so a
 * loop must not survive this. What the page can still show is kept: a
 * picture's box, an auto frame's size and a group's box are worked out
 * again (settle.ts) rather than trusted.
 */

const isSize = (v: number) => Number.isFinite(v) && v > 0

/**
 * The object with a usable box, or null when it can't have one. A picture
 * takes the box of its pixel size; an auto frame or a group gets a stand-in
 * that settleScene replaces.
 */
function withBox(item: Item): Item | null {
  const okW = isSize(item.w)
  const okH = isSize(item.h)
  if (okW && okH) return item
  if (item.kind === 'image') {
    const { sized: _sized, crop: _crop, ...rest } = item
    return { ...rest, ...imageBox(item.natural) }
  }
  const derived =
    item.kind === 'group' ||
    (item.kind === 'frame' && item.layoutMode === 'auto')
  if (!derived) return null
  const next = { ...item, w: okW ? item.w : 1, h: okH ? item.h : 1 }
  if (next.kind === 'frame') {
    if (!okW) delete next.fixedWidth
    if (!okH) delete next.fixedHeight
  }
  return next
}

/** The first of `id`-2, `id`-3, … that is not in `taken`. */
function freeId(id: string, taken: Set<string>): string {
  let n = 2
  while (taken.has(`${id}-${n}`)) n++
  return `${id}-${n}`
}

/** The ids whose frameId chain comes back to themselves. */
function loopIds(ownerOf: ReadonlyMap<string, string | undefined>) {
  const loop = new Set<string>()
  const done = new Set<string>()
  for (const start of ownerOf.keys()) {
    const path: string[] = []
    let id: string | undefined = start
    while (id !== undefined && !done.has(id) && !path.includes(id)) {
      path.push(id)
      id = ownerOf.get(id)
    }
    if (id !== undefined && path.includes(id)) {
      for (const p of path.slice(path.indexOf(id))) loop.add(p)
    }
    for (const p of path) done.add(p)
  }
  return loop
}

/**
 * Drops objects that can't have a usable box (withBox), repeats of an id
 * and objects past `limit`; a second picture of another stored file under
 * a used id stays under a new one (freeId). Puts a bad x or y at 0, drops
 * a rotation that is no finite number, and takes objects out of a frameId
 * that is missing, not a frame or group, or part of a loop. A clean scene
 * comes back as itself, unchanged objects as the same objects.
 */
export function sanitizeScene(scene: Scene, limit = MAX_ITEMS): Scene {
  const taken = new Set(scene.items.map((it) => it.id))
  const first = new Map<string, Item>()
  const kept: Item[] = []
  for (const item of scene.items) {
    if (kept.length >= limit) break
    let it = withBox(item)
    if (!it) continue
    const was = first.get(it.id)
    if (was) {
      const file = it.kind === 'image' ? it.img?.id : undefined
      const other = was.kind === 'image' ? was.img?.id : undefined
      if (!file || !other || file === other) continue
      it = { ...it, id: freeId(it.id, taken) }
      taken.add(it.id)
    }
    if (it.rotation !== undefined && !Number.isFinite(it.rotation)) {
      const { rotation: _rotation, ...rest } = it
      it = rest as Item
    }
    first.set(it.id, it)
    kept.push(it)
  }

  const byId = new Map(kept.map((it) => [it.id, it]))
  const ownerOf = new Map(
    kept.map((it) => {
      const owner = it.frameId === undefined ? undefined : byId.get(it.frameId)
      const ok = owner?.kind === 'frame' || owner?.kind === 'group'
      return [it.id, ok ? it.frameId : undefined]
    })
  )
  const loop = loopIds(ownerOf)

  const items = kept.map((it): Item => {
    const frameId = loop.has(it.id) ? undefined : ownerOf.get(it.id)
    const x = Number.isFinite(it.x) ? it.x : 0
    const y = Number.isFinite(it.y) ? it.y : 0
    if (frameId === it.frameId && x === it.x && y === it.y) return it
    const next = { ...it, x, y }
    if (frameId === undefined) delete next.frameId
    return next
  })

  const same =
    items.length === scene.items.length &&
    items.every((it, i) => it === scene.items[i])
  return same ? scene : { ...scene, items }
}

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
import type { Item, Project, Scene } from '../types'
import { blankDerived, settleScene } from './scene/settle'

/*
 * Two tabs can change the same stored project. When the stored copy moved
 * on since this tab read it, both sides' changes are merged if they touch
 * different things: field by field, and item by item in lists of things
 * with ids (messages, parts, canvas objects). Something changed on both
 * sides in different ways can't be merged. The canvas merges without the
 * values its other fields decide (settle.ts), which are worked out again.
 */

export const CONFLICT = Symbol('conflict')

type Merged = unknown

type Fields = Record<string, unknown>

const isFields = (v: unknown): v is Fields =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Deep equality of stored data; a field set to undefined counts as absent. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    return a.every((x, i) => sameValue(x, b[i]))
  }
  if (!isFields(a) || !isFields(b)) return false
  const ka = Object.keys(a).filter((k) => a[k] !== undefined)
  const kb = Object.keys(b).filter((k) => b[k] !== undefined)
  return ka.length === kb.length && ka.every((k) => sameValue(a[k], b[k]))
}

/** The ids of a list whose items all have a distinct string id, else null. */
function idsOf(list: unknown[]): string[] | null {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const x of list) {
    if (!isFields(x) || typeof x.id !== 'string' || seen.has(x.id)) return null
    seen.add(x.id)
    ids.push(x.id)
  }
  return ids
}

const byId = (list: unknown[]) =>
  new Map(list.map((x) => [(x as Fields).id as string, x]))

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}

/**
 * How a merge treats changes both sides made. `ordered`: both may add and
 * restack (the canvas's objects; messages from two tabs can't be told
 * apart in order). `theirsWin`: where both changed one thing, theirs stays.
 */
export type MergeRules = { ordered: boolean; theirsWin: boolean }

const STRICT: MergeRules = { ordered: false, theirsWin: false }

/**
 * The merged order of a list: every id of `kept`. The ids `base` had keep
 * the order of the side that changed their order (base's when neither
 * did); an id one side added goes below the next id above it on that
 * side, or on top. Null when both sides changed the order differently,
 * unless theirs wins, or, for a list that is not `ordered`, when both
 * sides added or restacked anything.
 */
export function mergeOrder(
  base: readonly string[],
  mine: readonly string[],
  theirs: readonly string[],
  kept: ReadonlySet<string>,
  rules: MergeRules = STRICT
): string[] | null {
  const inBase = new Set(base)
  const old = (ids: readonly string[]) =>
    ids.filter((id) => inBase.has(id) && kept.has(id))
  const added = (ids: readonly string[]) =>
    ids.some((id) => !inBase.has(id) && kept.has(id))
  const ob = old(base)
  const om = old(mine)
  const ot = old(theirs)
  const mineMoved = !sameOrder(om, ob)
  const theirsMoved = !sameOrder(ot, ob)
  const both = rules.ordered
    ? mineMoved && theirsMoved && !sameOrder(om, ot)
    : (mineMoved || added(mine)) && (theirsMoved || added(theirs))
  if (both && !rules.theirsWin) return null
  const out = theirsMoved ? ot : om
  const placed = new Set(out)
  for (const side of [mine, theirs]) {
    for (let i = side.length - 1; i >= 0; i--) {
      const id = side[i]
      if (placed.has(id) || !kept.has(id)) continue
      const above = side.slice(i + 1).find((x) => placed.has(x))
      out.splice(above === undefined ? out.length : out.indexOf(above), 0, id)
      placed.add(id)
    }
  }
  return out
}

/**
 * The merge of three lists of things with ids, or CONFLICT: an item both
 * sides added must be the same, and one deleted on one side unchanged on
 * the other (where theirs wins, theirs decides both).
 */
function mergeLists(
  base: unknown[],
  mine: unknown[],
  theirs: unknown[],
  rules: MergeRules
) {
  const b = idsOf(base)
  const m = idsOf(mine)
  const t = idsOf(theirs)
  if (!b || !m || !t) return rules.theirsWin ? theirs : CONFLICT
  const B = byId(base)
  const M = byId(mine)
  const T = byId(theirs)
  const kept = new Map<string, unknown>()
  for (const id of new Set([...b, ...m, ...t])) {
    if (M.has(id) && T.has(id)) {
      let v: Merged
      if (B.has(id)) v = merge3(B.get(id), M.get(id), T.get(id), rules)
      else if (sameValue(M.get(id), T.get(id)) || rules.theirsWin) v = T.get(id)
      else v = CONFLICT
      if (v === CONFLICT) return CONFLICT
      kept.set(id, v)
    } else if (M.has(id) || T.has(id)) {
      const side = M.has(id) ? M.get(id) : T.get(id)
      // Added on one side: kept. Deleted on one side: gone, unless the
      // other side changed it meanwhile.
      if (!B.has(id)) kept.set(id, side)
      else if (!sameValue(side, B.get(id))) {
        if (!rules.theirsWin) return CONFLICT
        if (T.has(id)) kept.set(id, side)
      }
    }
  }
  const order = mergeOrder(b, m, t, new Set(kept.keys()), rules)
  if (!order) return CONFLICT
  const out = order.map((id) => kept.get(id))
  if (sameOrder(order, m) && out.every((x, i) => x === mine[i])) return mine
  return out
}

function mergeFields(
  base: Fields,
  mine: Fields,
  theirs: Fields,
  rules: MergeRules
) {
  const out: Fields = {}
  for (const k of new Set([
    ...Object.keys(base),
    ...Object.keys(mine),
    ...Object.keys(theirs),
  ])) {
    const v = merge3(base[k], mine[k], theirs[k], rules)
    if (v === CONFLICT) return CONFLICT
    if (v !== undefined) out[k] = v
  }
  return out
}

/**
 * One value holding the changes `mine` and `theirs` made to `base`, or
 * CONFLICT where both changed one thing differently (see MergeRules).
 */
export function merge3(
  base: unknown,
  mine: unknown,
  theirs: unknown,
  rules = STRICT
): Merged {
  // Mine first when theirs is unchanged, so untouched values keep their identity.
  if (sameValue(theirs, base) || sameValue(mine, theirs)) return mine
  if (sameValue(mine, base)) return theirs
  if (Array.isArray(base) && Array.isArray(mine) && Array.isArray(theirs)) {
    return mergeLists(base, mine, theirs, rules)
  }
  if (isFields(base) && isFields(mine) && isFields(theirs)) {
    return mergeFields(base, mine, theirs, rules)
  }
  return rules.theirsWin ? theirs : CONFLICT
}

/**
 * `scene` with each object that equals one of `like`'s (same id) taken from
 * there, and `like` itself when the whole scene equals it: the canvas and
 * the undo steps tell changes apart by reference.
 */
export function keepIdentity(scene: Scene, ...like: Scene[]): Scene {
  const known = like.map((l) => new Map(l.items.map((it) => [it.id, it])))
  const items = scene.items.map((it): Item => {
    for (const ids of known) {
      const old = ids.get(it.id)
      if (old && (old === it || sameValue(old, it))) return old
    }
    return it
  })
  for (const l of [scene, ...like]) {
    const same =
      l.background === scene.background &&
      l.items.length === items.length &&
      items.every((it, i) => it === l.items[i])
    if (same) return l
  }
  return { ...scene, items }
}

/**
 * merge3 of two scenes, comparing only what decides their derived values.
 * Both sides may add and restack objects (mergeOrder); with `theirsWin`
 * theirs stays where both changed one thing.
 */
export function mergeScenes(
  base: Scene,
  mine: Scene,
  theirs: Scene,
  theirsWin = false
): Scene | typeof CONFLICT {
  if (theirs === base || mine === theirs) return mine
  if (mine === base) return theirs
  const v = merge3(
    blankDerived(base),
    blankDerived(mine),
    blankDerived(theirs),
    {
      ordered: true,
      theirsWin,
    }
  )
  if (v === CONFLICT) return CONFLICT
  return keepIdentity(settleScene(v as Scene), mine, theirs)
}

/** merge3 of one field of a project. */
const mergeField = (
  key: string,
  base: unknown,
  mine: unknown,
  theirs: unknown,
  theirsWin = false
) =>
  key === 'scene'
    ? mergeScenes(base as Scene, mine as Scene, theirs as Scene, theirsWin)
    : merge3(base, mine, theirs, { ordered: false, theirsWin })

/**
 * `mine` and `theirs` both started from `base`: one project holding both
 * sides' changes, or null when they changed the same thing differently
 * (with `theirsWin`, theirs stays there instead). Money spent adds up; the
 * newer edit time wins.
 */
export function mergeProjects(
  base: Project,
  mine: Project,
  theirs: Project,
  theirsWin = false
): Project | null {
  const b = base as unknown as Fields
  const m = mine as unknown as Fields
  const t = theirs as unknown as Fields
  const out: Fields = {}
  for (const k of new Set([
    ...Object.keys(b),
    ...Object.keys(m),
    ...Object.keys(t),
  ])) {
    if (k === 'cost' || k === 'updatedAt') continue
    const v = mergeField(k, b[k], m[k], t[k], theirsWin)
    if (v === CONFLICT) return null
    if (v !== undefined) out[k] = v
  }
  return {
    ...(out as unknown as Project),
    cost: mine.cost + theirs.cost - base.cost,
    updatedAt: Math.max(mine.updatedAt, theirs.updatedAt),
  }
}

/**
 * This tab's `mine` saved over the `stored` record, both from `base`: the
 * changes of both. Where both changed one thing differently (two new
 * titles), the stored one stays, and only there (`lost`: a change of
 * this tab's did not); everything else merges as mergeProjects does,
 * canvas objects one by one and money spent adding up, so a picture this
 * tab drew stays.
 */
export function mergeOverStored(
  base: Project,
  mine: Project,
  stored: Project
): { project: Project; lost: boolean } {
  const merged = mergeProjects(base, mine, stored)
  if (merged) return { project: merged, lost: false }
  return {
    project: mergeProjects(base, mine, stored, true) ?? stored,
    lost: true,
  }
}

/**
 * The record to store for `cur`: this tab's own edits (fields that are no
 * longer the object it read) over the stored record `raw`. Fields it never
 * touched keep the stored value, so what loading settled for display (a
 * reply cut off by a closed page) is not written back. The canvas goes
 * object by object the same way: a picture shown as failed because the
 * tab drawing it was another stays as stored when only the background
 * changed here; where this tab changed what the stored copy has otherwise,
 * this tab's change stays.
 */
export function ownChanges(raw: Project, view: Project, cur: Project): Project {
  const out: Fields = { ...raw }
  const a = view as unknown as Fields
  const b = cur as unknown as Fields
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (a[k] === b[k]) continue
    if (b[k] === undefined) delete out[k]
    else out[k] = b[k]
  }
  if (view.scene !== cur.scene) {
    const scene = mergeScenes(view.scene, raw.scene, cur.scene, true)
    if (scene !== CONFLICT) out.scene = scene
  }
  return out as unknown as Project
}

/**
 * What this tab shows for a merged `record`: its own objects where the
 * record kept the stored value it read (`raw`, shown as `view`).
 */
export function shownAfterMerge(
  raw: Project,
  view: Project,
  record: Project
): Project {
  const r = raw as unknown as Fields
  const v = view as unknown as Fields
  const out: Fields = {}
  for (const [k, x] of Object.entries(record as unknown as Fields)) {
    out[k] = x === r[k] ? v[k] : x
  }
  return out as unknown as Project
}

/**
 * `latest` moved on from `prev` while `merged` (also from `prev`) was being
 * stored: `latest`'s newer edits on top of `merged`. A field both changed
 * keeps `latest`'s value; it is saved again with the next save. Money
 * spent adds up, as in mergeProjects; the newer edit time wins.
 */
export function rebase(prev: Project, latest: Project, merged: Project) {
  const p = prev as unknown as Fields
  const l = latest as unknown as Fields
  const m = merged as unknown as Fields
  const out: Fields = {}
  for (const k of new Set([...Object.keys(l), ...Object.keys(m)])) {
    if (k === 'cost' || k === 'updatedAt') continue
    let v: unknown
    if (l[k] === p[k]) v = m[k]
    else {
      v = mergeField(k, p[k], l[k], m[k])
      if (v === CONFLICT) v = l[k]
    }
    if (v !== undefined) out[k] = v
  }
  return {
    ...(out as unknown as Project),
    cost: latest.cost + merged.cost - prev.cost,
    updatedAt: Math.max(latest.updatedAt, merged.updatedAt),
  }
}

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
import { CONFLICT, keepIdentity, merge3, sameValue } from '../project-merge'
import { blankDerived, settleScene } from './settle'

/*
 * 撤销 and 重做 on the canvas. The drawing engine writes into the same scene
 * while the user edits, so undo does not swap the old scene back: it makes
 * the step's own change, reversed, on the scene as it is now. Objects added
 * since, and fields the step did not touch, stay as they are. Values that
 * other fields decide (settle.ts) are left out of the change and worked out
 * again afterwards, so they never clash.
 */

const LIMIT = 60

/** One edit: the scene and the selected ids just before and just after it. */
export type Step = {
  before: Scene
  after: Scene
  selBefore: readonly string[]
  selAfter: readonly string[]
}

/**
 * Commits that make one step, like a run of arrow-key nudges: the same `op`
 * on the same objects, each at most `within` ms after the one before.
 */
export type Burst = {
  op: string
  ids: readonly string[]
  at: number
  within: number
}

export type History = {
  /** Oldest first. */
  past: readonly Step[]
  /** The next step to redo is last. */
  future: readonly Step[]
  /** The last commit's burst, while the next commit may still join it. */
  burst: Burst | null
}

export const emptyHistory: History = { past: [], future: [], burst: null }

/**
 * A change undo or redo did not make because the value had since been
 * changed to a third one; the current value stays.
 */
export type Conflict =
  | { id: string; field: string }
  | { id: null; field: 'background' | 'order' }

/**
 * What an object that undo or redo puts back should be now. A picture still
 * drawing when it was deleted may have finished since; the engine could not
 * write to an object that was gone, so only the caller knows. Null: it
 * cannot come back (its request was cancelled when it was deleted).
 */
export type CaughtUp = (item: Item) => Item | null

export type Applied = {
  history: History
  scene: Scene
  /** The selection as it was before the step (undo) or after it (redo). */
  selection: readonly string[]
  conflicts: Conflict[]
}

type Fields = Record<string, unknown>

/**
 * `h` with `step` as the newest step. A step that leaves the scene as it was
 * (a camera or selection change, a nudge its frame put back) is none.
 */
export function push(h: History, step: Step, burst?: Burst): History {
  if (sameValue(step.after, step.before)) return h
  const top = h.past.at(-1)
  // A burst joins only when nothing else changed the scene in between, so
  // the joined step holds no engine writes.
  if (
    top &&
    h.burst &&
    burst &&
    joins(h.burst, burst) &&
    step.before === top.after
  ) {
    const joined = { ...step, before: top.before, selBefore: top.selBefore }
    return { past: [...h.past.slice(0, -1), joined], future: [], burst }
  }
  return {
    past: [...h.past, step].slice(-LIMIT),
    future: [],
    burst: burst ?? null,
  }
}

/** Takes back the newest step on `scene`; null when there is none. */
export function undo(
  h: History,
  scene: Scene,
  caughtUp?: CaughtUp
): Applied | null {
  const step = h.past.at(-1)
  if (!step) return null
  const { next, conflicts } = applyChange(
    step.after,
    step.before,
    scene,
    caughtUp
  )
  return {
    history: {
      past: h.past.slice(0, -1),
      future: [...h.future, step],
      burst: null,
    },
    scene: next,
    selection: step.selBefore,
    conflicts,
  }
}

/** Makes the last undone step again on `scene`; null when there is none. */
export function redo(
  h: History,
  scene: Scene,
  caughtUp?: CaughtUp
): Applied | null {
  const step = h.future.at(-1)
  if (!step) return null
  const { next, conflicts } = applyChange(
    step.before,
    step.after,
    scene,
    caughtUp
  )
  return {
    history: {
      past: [...h.past, step],
      future: h.future.slice(0, -1),
      burst: null,
    },
    scene: next,
    selection: step.selAfter,
    conflicts,
  }
}

function joins(last: Burst, next: Burst): boolean {
  const ids = new Set(last.ids)
  return (
    next.op === last.op &&
    next.at - last.at <= next.within &&
    next.ids.length === ids.size &&
    next.ids.every((id) => ids.has(id))
  )
}

const byId = (items: readonly Item[]) => new Map(items.map((i) => [i.id, i]))

const sameOrder = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i])

/** The change from `was` to `want`, made on `now`. */
function applyChange(was: Scene, want: Scene, now: Scene, caughtUp?: CaughtUp) {
  const from = blankDerived(was)
  const to = blankDerived(want)
  const cur = blankDerived(now)
  const conflicts: Conflict[] = []
  const F = byId(from.items)
  const T = byId(to.items)
  const kept: Item[] = []
  for (const c of cur.items) {
    const f = F.get(c.id)
    const t = T.get(c.id)
    // Removed by the change, even when changed since: the user asked for it.
    if (f && !t) continue
    kept.push(f && t && f !== t ? mergeItem(f, t, c, conflicts) : c)
  }
  const items = release(
    byId(cur.items),
    putBack(to, F, reorder(from, to, kept, conflicts), caughtUp)
  )

  let background = cur.background
  const bg = merge3(from.background, to.background, cur.background)
  if (bg === CONFLICT) conflicts.push({ id: null, field: 'background' })
  else background = bg as Scene['background']

  const next = settleScene({ ...cur, background, items })
  return { next: keepIdentity(next, now, want), conflicts }
}

/** The fields the change from `f` to `t` touched, made on `c`. */
function mergeItem(f: Item, t: Item, c: Item, conflicts: Conflict[]): Item {
  if (c === f) return t
  const was = f as Fields
  const want = t as Fields
  const now = c as Fields
  let out: Fields | null = null
  for (const k of new Set([...Object.keys(was), ...Object.keys(want)])) {
    if (sameValue(was[k], want[k])) continue
    const v = merge3(was[k], want[k], now[k])
    if (v === CONFLICT) {
      conflicts.push({ id: c.id, field: k })
      continue
    }
    if (sameValue(v, now[k])) continue
    out ??= { ...now }
    if (v === undefined) delete out[k]
    else out[k] = v
  }
  return out ? (out as Item) : c
}

/**
 * The change's new stacking order of the objects it kept, when they are
 * still stacked as it left them; objects added since keep their places.
 */
function reorder(from: Scene, to: Scene, items: Item[], conflicts: Conflict[]) {
  const here = new Set(items.map((i) => i.id))
  const inFrom = new Set(from.items.map((i) => i.id))
  const inTo = new Set(to.items.map((i) => i.id))
  const was = from.items
    .filter((i) => inTo.has(i.id) && here.has(i.id))
    .map((i) => i.id)
  const want = to.items
    .filter((i) => inFrom.has(i.id) && here.has(i.id))
    .map((i) => i.id)
  if (sameOrder(was, want)) return items
  const shared = new Set(was)
  const now = items.filter((i) => shared.has(i.id)).map((i) => i.id)
  if (sameOrder(now, want)) return items
  if (!sameOrder(now, was)) {
    conflicts.push({ id: null, field: 'order' })
    return items
  }
  const at = byId(items)
  let k = 0
  return items.map((i) => (shared.has(i.id) ? (at.get(want[k++]) as Item) : i))
}

/**
 * Objects in `to` that the change adds go back where they were: below the
 * next object in `to` that is here, or on top.
 */
function putBack(
  to: Scene,
  from: Map<string, Item>,
  items: Item[],
  caughtUp?: CaughtUp
) {
  const here = new Set(items.map((i) => i.id))
  const out = [...items]
  // Last first, so an object's neighbour above has gone back before it.
  for (let i = to.items.length - 1; i >= 0; i--) {
    const t = to.items[i]
    if (from.has(t.id) || here.has(t.id)) continue
    const back = caughtUp ? caughtUp(t) : t
    if (!back) continue
    const next = to.items.slice(i + 1).find((x) => here.has(x.id))
    const at = next ? out.findIndex((x) => x.id === next.id) : out.length
    out.splice(at, 0, back)
    here.add(t.id)
  }
  return out
}

/**
 * Objects still in a frame or group the change took away, such as pictures
 * the engine added to it, move to the container around it, as when a frame
 * is deleted, so no frameId points at nothing.
 */
function release(cur: Map<string, Item>, items: Item[]) {
  const here = new Set(items.map((i) => i.id))
  const gone = new Set([...cur.keys()].filter((id) => !here.has(id)))
  if (!gone.size) return items
  return items.map((item) => {
    let p = item.frameId
    if (p === undefined || !gone.has(p)) return item
    for (let hops = 0; p !== undefined && gone.has(p); hops++) {
      p = hops < gone.size ? cur.get(p)?.frameId : undefined
    }
    const out = { ...item }
    if (p === undefined) delete out.frameId
    else out.frameId = p
    return out
  })
}

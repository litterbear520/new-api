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
import { MAX_ITEMS } from '../scene/layout'
import {
  bringForward,
  bringToFront,
  createContainer,
  duplicate,
  insertCopies,
  lockedIn,
  mergePlan,
  moveItems,
  selectionRoots,
  sendBackward,
  sendToBack,
  setLocked,
  ungroup,
  visibleItems,
  withDescendants,
} from '../scene/ops'
import { rotatedBox } from '../scene/rotation'
import type { Ctx } from './context'
import { newObjectId } from './create'
import { report } from './dom'
import {
  containable,
  drawnRect,
  isShown,
  mergeable,
  sRect,
  ticket,
  toWorld,
} from './query'
import type { CommitBurst } from './types'

/*
 * Commands on the selection, from the keys and the menus: group, ungroup,
 * restack, lock, duplicate, copy and paste, 合并图层, the arrow keys'
 * nudges and Tab. Each change is one edit sent to the page (one step of
 * 撤销).
 */

const RESTACK: Record<string, (s: Scene, ids: readonly string[]) => Scene> = {
  front: bringToFront,
  forward: bringForward,
  backward: sendBackward,
  back: sendToBack,
}

/** The clipboard's mark for objects copied on the canvas. */
export const CLIP_TYPE = 'application/x-bear-draw-objects'

/** Arrow-key nudges this close together are one step of 撤销. */
const NUDGE_MS = 500

export function createCommands(c: Ctx) {
  const ids = () => [...c.sel]

  /** Sends `edit` unless it changes nothing on the scene shown now. */
  function send(
    edit: (s: Scene) => Scene,
    select?: readonly string[],
    burst?: CommitBurst
  ): boolean {
    if (c.readOnly || edit(c.scene) === c.scene) return false
    c.fx.commit(edit, select, burst)
    return true
  }

  /** Only the user's own new objects count against the limit. */
  function full(adding: number): boolean {
    if (c.scene.items.length + adding <= MAX_ITEMS) return false
    c.fx.toast(c.L.tooMany, 2600)
    return true
  }

  /** Names for the copies of `list`, by the original's id. */
  function names(list: readonly Item[]): (old: string) => string {
    const made = new Map(list.map((it) => [it.id, newObjectId(it.kind)]))
    return (old) => made.get(old) ?? newObjectId('copy')
  }

  /**
   * Copies of pictures named as the replica names a picture it shows
   * without a name of its own, 「图片 N」 by its place among the pictures
   * (the next free number): the chat and the planner call pictures by
   * name, so a copy never takes its original's.
   */
  function nameCopies(s: Scene, copies: ReadonlySet<string>): Scene {
    const pictures = s.items.filter((it) => it.kind === 'image')
    if (!pictures.some((it) => copies.has(it.id))) return s
    const taken = new Set(
      pictures.filter((it) => !copies.has(it.id)).map((it) => it.label)
    )
    let n = taken.size
    const items = s.items.map((it) => {
      if (it.kind !== 'image' || !copies.has(it.id)) return it
      let label = c.L.pictureName(++n)
      while (taken.has(label)) label = c.L.pictureName(++n)
      taken.add(label)
      return { ...it, label }
    })
    return { ...s, items }
  }

  /** What would be copied: only finished pictures go along (insertCopies). */
  const copyable = (list: readonly Item[]) =>
    list.filter((it) => it.kind !== 'image' || it.status === 'ready')

  function group(): boolean {
    const roots = selectionRoots(c.scene, ids()).map((it) => it.id)
    if (roots.length < 2 || full(1)) return false
    const id = newObjectId('group')
    return send((s) => createContainer(s, roots, 'group', id), [id])
  }

  /** 自动整理 (C-24): a new auto frame lays the selection out in rows. */
  function arrange(): boolean {
    const roots = containable(c)
    if (!roots || full(1)) return false
    const id = newObjectId('frame')
    return send((s) => createContainer(s, roots, 'frame', id), [id])
  }

  function ungroupSel(): boolean {
    const groups = new Set(
      c.scene.items
        .filter(
          (it) =>
            it.kind === 'group' && c.sel.has(it.id) && !lockedIn(c.scene, it.id)
        )
        .map((it) => it.id)
    )
    if (!groups.size) return false
    const members = c.scene.items
      .filter((it) => it.frameId && groups.has(it.frameId))
      .map((it) => it.id)
    const rest = ids().filter((id) => !groups.has(id))
    return send(
      (s) => [...groups].reduce((acc, id) => ungroup(acc, id), s),
      [...rest, ...members]
    )
  }

  /** Locks the selection, or unlocks it when all of it is locked. */
  function lock(): boolean {
    const sel = ids()
    const list = c.scene.items.filter((it) => c.sel.has(it.id))
    if (!list.length) return false
    const on = !list.every((it) => it.locked)
    return send((s) => setLocked(s, sel, on))
  }

  function duplicateSel(): boolean {
    const roots = selectionRoots(c.scene, ids())
    const list = copyable(
      withDescendants(
        c.scene,
        roots.map((it) => it.id)
      )
    )
    if (!list.length || full(list.length)) return false
    const newId = names(list)
    const kept = new Set(list.map((it) => it.id))
    const select = roots
      .filter((it) => kept.has(it.id))
      .map((it) => newId(it.id))
    const copies = new Set(list.map((it) => newId(it.id)))
    return send(
      (s) =>
        nameCopies(
          duplicate(
            s,
            roots.map((it) => it.id),
            newId
          ),
          copies
        ),
      select
    )
  }

  /**
   * Keeps the selection to paste on this canvas; `clipboard` (a copy
   * event's) gets the mark for it instead of what it held. False when
   * nothing is selected.
   */
  function copy(clipboard?: Pick<DataTransfer, 'setData'> | null): boolean {
    const roots = selectionRoots(c.scene, ids())
    const items = withDescendants(
      c.scene,
      roots.map((it) => it.id)
    )
    if (!items.length) return false
    const token = newObjectId('clip')
    c.clip = {
      epoch: c.epoch,
      items,
      roots: roots.map((it) => it.id),
      pastes: 0,
      token,
    }
    clipboard?.setData(CLIP_TYPE, token)
    return true
  }

  /**
   * 复制 in a menu: the browser's own copy runs, so the clipboard gets the
   * mark as with ⌘C and ⌘V pastes it, or what the user copied elsewhere
   * since. Without that command the copy is kept for 粘贴 in the menu.
   */
  function copyFromMenu(): boolean {
    let done = false
    const write = (e: ClipboardEvent) => {
      e.stopImmediatePropagation()
      done = copy(e.clipboardData)
      if (done) e.preventDefault()
    }
    window.addEventListener('copy', write, { capture: true })
    try {
      document.execCommand('copy')
    } catch {
      // No copy command in this browser.
    } finally {
      window.removeEventListener('copy', write, { capture: true })
    }
    return done || copy()
  }

  /**
   * Copies of what was copied, centred in the view (each paste after the
   * first a little further down and right). `token`: the clipboard's, which
   * must be the one written when they were copied; null when unknown.
   */
  function paste(token?: string | null): boolean {
    const clip = c.clip
    if (!clip || clip.epoch !== c.epoch || c.readOnly) return false
    if (token != null && token !== clip.token) return false
    const list = copyable(clip.items)
    if (!list.length || full(list.length)) return false
    let b: { x: number; y: number; w: number; h: number } | null = null
    for (const id of clip.roots) {
      const it = list.find((x) => x.id === id)
      if (!it) continue
      const r = rotatedBox(it)
      b = b
        ? {
            x: Math.min(b.x, r.x),
            y: Math.min(b.y, r.y),
            w: Math.max(b.x + b.w, r.x + r.w) - Math.min(b.x, r.x),
            h: Math.max(b.y + b.h, r.y + r.h) - Math.min(b.y, r.y),
          }
        : r
    }
    if (!b) return false
    const mid = toWorld(c, { x: c.W / 2, y: c.H / 2 })
    const step = 25 * clip.pastes
    const dx = Math.round(mid.x - (b.x + b.w / 2)) + step
    const dy = Math.round(mid.y - (b.y + b.h / 2)) + step
    const newId = names(list)
    const kept = new Set(list.map((it) => it.id))
    const select = clip.roots.filter((id) => kept.has(id)).map(newId)
    const items = clip.items
    const copies = new Set(list.map((it) => newId(it.id)))
    const done = send(
      (s) => nameCopies(insertCopies(s, items, dx, dy, newId, false), copies),
      select
    )
    if (done) clip.pastes += 1
    return done
  }

  function nudge(dx: number, dy: number): boolean {
    const sel = ids()
    if (!sel.length) return false
    const burst = { op: 'nudge', ids: sel, at: Date.now(), within: NUDGE_MS }
    send((s) => moveItems(s, sel, dx, dy), undefined, burst)
    return true
  }

  /** Brings the object into view when it is off screen, at the same zoom. */
  function reveal(id: string) {
    const w = drawnRect(c, id)
    if (!w) return
    const r = sRect(c, w.x, w.y, w.w, w.h)
    if (r.x >= 0 && r.y >= 0 && r.x + r.w <= c.W && r.y + r.h <= c.H) return
    c.fitTarget = null
    const s = c.cam.s
    c.fx.animateCam({
      x: c.W / 2 - (w.x + w.w / 2) * s,
      y: c.H / 2 - (w.y + w.h / 2) * s,
      s,
    })
  }

  /**
   * Tab: the next object in stacking order becomes the selection (Shift:
   * the one before). Past the last one, false: the keyboard moves on.
   */
  function tabTo(back: boolean): boolean {
    const order = visibleItems(c.scene)
      .map((it) => it.id)
      .filter((id) => isShown(c, id))
    if (!order.length) return false
    // From the selection, or from before the first (after the last).
    let at = back ? order.length : -1
    if (c.sel.size) at = order.findIndex((id) => c.sel.has(id))
    const next = at + (back ? -1 : 1)
    const id = order[next]
    if (id === undefined) return false
    c.fx.setSel([id])
    reveal(id)
    return true
  }

  function command(id: string): boolean {
    const restack = RESTACK[id]
    if (restack) {
      const sel = ids()
      return send((s) => restack(s, sel))
    }
    switch (id) {
      case 'group':
        return group()
      case 'arrange':
        return arrange()
      case 'ungroup':
        return ungroupSel()
      case 'lock':
        return lock()
      case 'duplicate':
        return duplicateSel()
      case 'copy':
        return copyFromMenu()
      case 'paste':
        return paste()
      case 'merge': {
        if (!mergeable(c)) return false
        // What is merged is decided as it is pressed: selecting something
        // else while its code loads does not change it.
        const plan = mergePlan(c.scene, [...c.sel])
        const ok = ticket(c)
        import('./merge-layers')
          .then(({ mergeLayers }) => mergeLayers(c, plan, ok))
          .catch(report)
        return true
      }
      default:
        return false
    }
  }

  return { command, nudge, tabTo, copy, paste }
}

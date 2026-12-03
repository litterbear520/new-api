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
import type { ImageItem, Item, ItemKind, Scene } from '../../types'
import { visibleItems } from '../scene/ops'
import { picturesByFrame, settleScene } from '../scene/settle'
import type { Ctx } from './context'
import { now, orderChildren } from './dom'
import { clamp, MAX_S, MIN_S } from './geometry'
import { editsPictures } from './query'
import type { Camera, CommitBurst, MarkStore, SceneEdit } from './types'

/*
 * The scene the page gives, shown: each object keeps its element by id and
 * only objects that are another reference are touched. During a gesture
 * the canvas shows what the gesture makes of the newest scene. The user's
 * changes go back to the page as edits (commit), never into a copy kept
 * here.
 */

const EMPTY: Scene = { v: 2, background: null, items: [] }

export function createReconcile(c: Ctx) {
  /** The scene coming back from the user's own edit (see commit). */
  let committing = false
  /** Pictures drawn under the pointer last time, away from their boxes. */
  let away = new Set<string>()
  /** The ids as last stacked. */
  let stacked: string[] = []
  const shownItem = (id: string): Item | undefined =>
    c.nodes.get(id)?.it ?? c.frames.get(id)?.it ?? c.objs.get(id)?.it

  /** The user's own edit (undo, redo, a panel) leaves the camera alone. */
  let own = false

  function setScene(scene: Scene, mine = false): string[] {
    if (scene === c.scene) return []
    const G = c.G
    // What the user holds went: the gesture stops, and what it did with it.
    if (G && c.fx.lost(G, scene)) c.fx.endGesture('cancel')
    const bg = c.scene.background
    c.scene = scene
    if (scene.background !== bg) c.fx.paintBackground()
    own = mine
    try {
      return show(true)
    } finally {
      own = false
      c.fx.checkPicture()
    }
  }

  function show(page = false): string[] {
    const shape = c.G ? c.fx.shaper(c.G) : null
    const p = shape?.(c.scene)
    const view = p?.scene ?? c.scene
    const held = p?.held
    const wasAway = away
    away = new Set(held?.keys())
    const kinds = c.fx.kinds
    const seen = new Map<string, ItemKind>()
    const added: Item[] = []
    const frameIds: string[] = []
    const pictures: ImageItem[] = []
    let moved = false
    let resized = false
    // Hidden objects, and what hidden frames and groups hold, are not shown.
    const items = view.items.some((it) => it.hidden)
      ? visibleItems(view)
      : view.items
    for (const it of items) {
      const kv = kinds[it.kind]
      if (!kv || seen.has(it.id)) continue
      seen.set(it.id, it.kind)
      if (it.kind === 'frame') frameIds.push(it.id)
      else if (it.kind === 'image') pictures.push(it)
      const was = shownItem(it.id)
      if (!kv.has(it.id) || !was) {
        kv.add(it)
        added.push(it)
        continue
      }
      const at = held?.get(it.id)
      if (was === it && !at && !wasAway.has(it.id)) continue
      if (kv.update(it, at)) moved = true
      if (it.kind === 'image' && (was.w !== it.w || was.h !== it.h)) {
        resized = true
      }
    }
    const gone: string[] = []
    for (const [kind, kv] of Object.entries(kinds)) {
      if (!kv) continue
      for (const id of kv.ids()) {
        if (seen.get(id) === kind) continue
        kv.remove(id)
        gone.push(id)
      }
    }
    c.gOrder = frameIds
    const kids = new Map<string, string[]>()
    for (const it of pictures) {
      // A set lays its pictures out apart from everything else: a selected
      // one may lift above its neighbours (canvas.css) without covering
      // what the scene stacks above it.
      const auto = c.frames.get(it.frameId ?? '')?.it.layoutMode === 'auto'
      const el = c.nodes.get(it.id)?.el
      el?.classList.toggle('is-laid', auto)
      el?.classList.toggle('is-cutout', it.meta.cutout === true)
      if (!it.frameId || !c.frames.has(it.frameId)) continue
      const list = kids.get(it.frameId)
      if (list) list.push(it.id)
      else kids.set(it.frameId, [it.id])
    }
    c.kids = kids
    // Elements stack as the page's scene has them until the gesture ends:
    // an element moved in the DOM drops its glide (the frame making room
    // would snap back instead).
    restack(p ? c.scene.items : view.items, seen)
    forget(gone)
    if (page) {
      // The user's own edit: the gesture that made it already did all this.
      if (!c.quiet && !committing) {
        if (!own) follow(added)
        if (moved) {
          c.fx.flowing()
          c.fx.settle()
        }
        if (resized) c.fx.keepFraming()
      }
      c.tbKey = ''
      if (c.tool === 'mark') c.fx.renderPanel()
      // 导出 packs a set with a finished picture: off until there is one.
      const sets = [...picturesByFrame(c.scene.items).values()]
      c.d.exportBtn.disabled = !sets.some((list) =>
        list.some((it) => it.status === 'ready')
      )
    }
    c.fx.invalidate()
    return added.map((it) => it.id)
  }

  /**
   * The elements in the scene's order, every kind together: what comes
   * later in the scene paints above. Frame titles keep their frames' order.
   */
  function restack(
    stack: readonly Item[],
    shown: ReadonlyMap<string, ItemKind>
  ) {
    const kinds = c.fx.kinds
    const ids: string[] = []
    const els: HTMLElement[] = []
    const done = new Set<string>()
    for (const it of stack) {
      const kv = kinds[it.kind]
      if (!kv || shown.get(it.id) !== it.kind || done.has(it.id)) continue
      done.add(it.id)
      const el = kv.el(it.id)
      if (!el) continue
      ids.push(it.id)
      els.push(el)
    }
    if (
      ids.length === stacked.length &&
      ids.every((id, i) => id === stacked[i])
    ) {
      return
    }
    stacked = ids
    orderChildren(c.d.nodesL, els)
    orderChildren(
      c.d.titlesL,
      ids.flatMap((id) => c.frames.get(id)?.tEl ?? [])
    )
  }

  /** Objects that went: out of the selection, hover, 对比 pick, rename, typing. */
  function forget(gone: string[]) {
    if (!gone.length) return
    let unselected = false
    for (const id of gone) {
      if (c.sel.delete(id)) unselected = true
      if (c.hoverId === id) c.hoverId = null
      if (c.hoverG === id) c.hoverG = null
      if (c.pick?.kind === 'compare' && c.pick.id === id) c.fx.cancelPick()
      if (c.renaming?.g.id === id) c.renaming = null
      if (c.editing?.id === id) {
        // Its element went with it: what was typed has nothing to go to.
        c.editing.pop?.remove()
        c.editing = null
      }
    }
    if (!unselected) return
    for (const n of c.nodes.values()) {
      n.el.classList.toggle('is-sel', c.sel.has(n.id))
    }
    c.o.onSelect?.([...c.sel])
  }

  /** New frames pull the camera along for a moment, and so do pictures landing in them. */
  function follow(added: Item[]) {
    if (c.o.autoFocus === false) return
    for (const it of added) {
      const f = c.follow
      if (it.kind === 'frame') {
        c.follow = { ids: [it.id], until: now() + 2000 }
        c.fx.scheduleFocus()
      } else if (f && f.until > now() && f.ids.includes(it.frameId ?? '')) {
        c.fx.scheduleFocus()
      }
    }
  }

  function reset(scene: Scene, camera: Camera | null, marks?: MarkStore) {
    c.fx.endGesture('cancel')
    // What was asked for the last project is dropped when it comes; a
    // picture tool ending now already sees the next one (it says nothing).
    c.epoch += 1
    // A picture tool belongs to the last project's picture.
    c.fx.endPicture()
    // A camera move not reported yet belongs to the last project.
    c.fx.flushCamera()
    window.clearTimeout(c.timers.mov)
    c.d.el.classList.remove('is-moving')
    c.fx.closeCompare(true)
    c.fx.closeMenu()
    c.renaming = null
    // Typing for the last project stops; what was typed is dropped.
    c.fx.dropText()
    c.follow = null
    window.clearTimeout(c.timers.focus)
    if (c.pick) c.fx.cancelPick()
    for (const kv of Object.values(c.fx.kinds)) {
      // Removing from a Map while going through its keys is safe.
      for (const id of kv?.ids() ?? []) kv?.remove(id)
    }
    const hadSel = c.sel.size > 0
    c.sel = new Set()
    if (hadSel) c.o.onSelect?.([])
    c.hoverId = null
    c.hoverG = null
    c.markCleared = null
    if (marks) c.marks = marks
    c.scene = EMPTY
    c.quiet = true
    try {
      setScene(scene)
    } finally {
      c.quiet = false
    }
    c.fx.paintBackground()
    if (camera) {
      c.fx.stopCam()
      c.fitTarget = null
      c.cam.x = Number(camera.x) || 0
      c.cam.y = Number(camera.y) || 0
      c.cam.s = clamp(Number(camera.s) || 1, MIN_S, MAX_S)
      c.camInit = true
    } else {
      c.fx.focus(null, { animate: false })
    }
    if (c.tool === 'mark') c.fx.renderPanel()
    c.fx.invalidate()
  }

  function commit(
    edit: SceneEdit,
    select?: readonly string[],
    burst?: CommitBurst
  ): boolean {
    return !c.readOnly && send(edit, select, burst)
  }

  function commitPicture(edit: SceneEdit) {
    if (editsPictures(c)) send(edit)
  }

  function send(
    edit: SceneEdit,
    select?: readonly string[],
    burst?: CommitBurst
  ): boolean {
    if (!c.alive) return false
    committing = true
    const after = select ?? [...c.sel]
    let changed: boolean | void
    try {
      // Every edit leaves the values the scene works out settled.
      changed = c.o.onCommit?.(
        (scene) => settleScene(edit(scene)),
        after,
        burst
      )
    } finally {
      committing = false
    }
    if (select) c.fx.setSel([...select])
    return !!c.o.onCommit && changed !== false
  }

  return { setScene, show, reset, commit, commitPicture }
}

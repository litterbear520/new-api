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
import { groupTarget, lockedIn } from '../scene/ops'
import type { Ctx, Gesture, NodeRec, TapGesture } from './context'
import { elOf } from './dom'
import { local, measure, selKind, selNode, toWorld } from './query'
import { createTouch } from './touch'
import type { MakeTool, Point } from './types'
import { CORNERS, MAKE_TOOLS } from './ui'

/*
 * Pointer input on the canvas: what a press starts (pan, marquee, drag,
 * move, frame drag, resize, 圈选 stroke, touch tap, a new object), the
 * moves, and the one way every gesture ends (endGesture).
 */

const isMake = (tool: string): tool is MakeTool =>
  MAKE_TOOLS.some((t) => t === tool)
export function createPointer(c: Ctx) {
  const d = c.d
  const touch = createTouch(c)

  function begin(g: Gesture) {
    c.G = g
    if (g.type === 'pan') d.el.classList.add('is-panning')
  }

  function nodeAt(t: Element): NodeRec | null {
    const ne = t.closest<HTMLElement>('.bd-cv-node')
    return ne ? (c.nodes.get(ne.dataset.cvId ?? '') ?? null) : null
  }

  /** The text, shape or line under the press. */
  function objAt(t: Element): string | null {
    const id = t.closest<HTMLElement>('.bd-cv-obj')?.dataset.cvId
    return id && c.objs.has(id) ? id : null
  }

  /**
   * What a press on object `hit` selects: the outermost group around it,
   * or, inside the selected group, the object itself. `child`: a click
   * that does not move then selects the object inside the group.
   */
  function target(hit: string): { id: string; child: string | null } {
    const id = groupTarget(c.scene, hit, [...c.sel])
    const inGroup = id !== hit && c.sel.has(id) && c.sel.size === 1
    return { id, child: inGroup ? hit : null }
  }

  /** A press on a frame title selects the frame and may drag it. */
  function pressTitle(title: HTMLElement, start: Point) {
    const g = c.frames.get(title.dataset.cvTitle ?? '')
    if (!g) return
    c.fx.setSel([g.id])
    c.fx.startFrameDrag(g, start)
  }

  /**
   * A press on an object: shift toggles it, then it may be dragged.
   * Pictures alone drag as pictures (frames make room); any other
   * selection, a picture inside a group too (it stays in the group),
   * moves as it is.
   */
  function press(e: PointerEvent, hit: string, pt: Point) {
    const { id, child } = target(hit)
    let collapse = child
    if (e.shiftKey) {
      select(id, true)
      if (!c.sel.has(id)) return
    } else if (!c.sel.has(id)) {
      c.fx.setSel([id])
    } else if (c.sel.size > 1) {
      collapse = id
    }
    const n = c.nodes.get(id)
    const pictures = [...c.sel].every((x) => {
      const m = c.nodes.get(x)
      const owner = m && c.scene.items.find((it) => it.id === m.it.frameId)
      return m && owner?.kind !== 'group' && !lockedIn(c.scene, x)
    })
    if (n && pictures) c.fx.startDrag(n, pt, collapse)
    else c.fx.startMove(id, pt, collapse)
  }

  /**
   * Picking: a press on a finished picture picks it (对比 compares it with
   * the first), one on empty canvas stops picking. True when it was taken.
   */
  function pickPress(n: NodeRec | null): boolean {
    const pick = c.pick
    if (!pick) return false
    if (!n) {
      c.fx.cancelPick()
      return true
    }
    if (n.status !== 'ready') return false
    if (pick.kind === 'reference') {
      c.pick = null
      c.fx.cancelPick()
      pick.done(n.id)
      return true
    }
    if (n.id === pick.id) return false
    c.fx.cancelPick()
    c.fx.compare(pick.id, n.id)
    return true
  }

  /** Selects what was tapped; Shift adds or takes away an object. */
  function select(id: string | null, shift: boolean) {
    if (!id || !shift) {
      c.fx.setSel(id ? [id] : [])
      return
    }
    const cur = selKind(c) === 'frame' ? new Set<string>() : new Set(c.sel)
    if (cur.has(id)) cur.delete(id)
    else cur.add(id)
    c.fx.setSel([...cur])
  }

  function onDown(e: PointerEvent) {
    const t = elOf(e.target)
    if (!t || t.closest('.bd-cv-ui') || t.closest('.bd-cv-tb')) return
    if (c.renaming?.nm.contains(t)) return
    if (c.editing?.el.contains(t)) return
    if (e.button === 2) return
    c.fx.closeMenu()
    if (c.renaming) c.fx.commitRename()
    // Picking a picture (a reference, 对比's second) takes a press before
    // the tool would: no tool acts until it is picked or cancelled.
    const picking = c.pick != null && e.button === 0 && !c.spaceDown
    // 裁剪 takes a press off the picture too (not one that pans the view).
    const panning = e.button !== 0 || c.tool === 'hand' || c.spaceDown
    if (!panning && !picking && c.picture?.tool?.press?.(e)) return
    measure(c)
    const pt = local(c, e)
    if (e.pointerType === 'touch' && touch.down(e.pointerId, pt)) return
    // The 重试 button and the usage log's link on a failed picture get a
    // normal click.
    if (t.closest('.bd-cv-node button, .bd-cv-node a[href]')) return
    if (document.activeElement !== d.el) d.el.focus({ preventScroll: true })
    c.fx.stopCam()
    try {
      d.el.setPointerCapture(e.pointerId)
    } catch {
      // The pointer may already be gone.
    }
    const panKey = (c.tool === 'hand' && !picking) || c.spaceDown
    if (e.button === 1 || (e.button === 0 && panKey)) {
      e.preventDefault()
      begin({ type: 'pan', last: pt })
      return
    }
    if (e.button !== 0) return
    const n = nodeAt(t)
    if (picking) {
      pickPress(n)
      return
    }
    const title = t.closest<HTMLElement>('[data-cv-title]')
    const hit = n?.id ?? objAt(t)
    // A picture in a group taps the group; plain pictures stay `node`.
    const tapObj = hit && target(hit).id !== n?.id ? target(hit).id : null
    // Only looking: a tap selects, a move pans (圈选 still draws).
    const marking = c.tool === 'mark' && n?.status === 'ready'
    if (c.readOnly && !marking) {
      const frame = title?.dataset.cvTitle ?? null
      begin({
        type: 'tap',
        start: pt,
        last: pt,
        node: n,
        obj: tapObj,
        title: frame,
        shift: e.shiftKey,
        moved: false,
      })
      return
    }
    if (isMake(c.tool)) {
      e.preventDefault()
      c.fx.make(c.tool, toWorld(c, pt))
      return
    }
    const corner = CORNERS.find(
      (k) => k === t.closest<HTMLElement>('[data-cv-handle]')?.dataset.cvHandle
    )
    if (corner && !c.readOnly) {
      // Pictures keep their ratio from any corner; the rest size freely.
      if (selNode(c)) c.fx.startResize(corner)
      else c.fx.startSize(pt)
      return
    }
    if (t.closest('[data-cv-rotate]') && !c.readOnly) {
      c.fx.startRotate(pt)
      return
    }
    if (title && !c.readOnly) {
      pressTitle(title, pt)
      return
    }
    if (c.tool === 'mark' && n?.status === 'ready') {
      c.fx.startMark(n, pt)
      return
    }
    const grabSelected =
      !!hit && c.sel.has(target(hit).id) && c.tool === 'select'
    if (e.pointerType === 'touch' && !grabSelected) {
      begin({
        type: 'tap',
        start: pt,
        last: pt,
        node: n,
        obj: tapObj,
        title: null,
        shift: false,
        moved: false,
      })
      return
    }
    if (c.tool === 'mark') {
      begin({ type: 'pan', last: pt })
      return
    }
    if (hit) {
      press(e, hit, pt)
      return
    }
    if (!e.shiftKey) c.fx.setSel([])
    const keep = e.shiftKey && selKind(c) !== 'frame'
    const base = keep ? new Set(c.sel) : new Set<string>()
    begin({ type: 'marquee', start: pt, base, moved: false })
  }

  function onMove(e: PointerEvent) {
    const pt = local(c, e)
    if (e.pointerType === 'touch' && touch.move(e.pointerId, pt)) return
    const G = c.G
    if (!G) {
      hoverCheck(e)
      return
    }
    switch (G.type) {
      case 'pan':
        c.fitTarget = null
        c.cam.x += pt.x - G.last.x
        c.cam.y += pt.y - G.last.y
        G.last = pt
        c.fx.moving()
        c.fx.invalidate()
        break
      case 'tap':
        if (!G.moved && Math.hypot(pt.x - G.start.x, pt.y - G.start.y) > 6) {
          G.moved = true
        }
        if (G.moved) {
          c.fitTarget = null
          c.cam.x += pt.x - G.last.x
          c.cam.y += pt.y - G.last.y
          c.fx.moving()
          c.fx.invalidate()
        }
        G.last = pt
        break
      case 'marquee':
        c.fx.marqueeMove(G, pt)
        break
      case 'drag':
        c.fx.dragMove(G, pt)
        break
      case 'move':
        c.fx.moveMove(G, pt)
        break
      case 'fdrag':
        c.fx.frameDragMove(G, pt)
        break
      case 'resize':
        c.fx.resizeMove(G, pt)
        break
      case 'size':
        c.fx.sizeMove(G, pt)
        break
      case 'rotate':
        c.fx.rotateMove(G, pt, e.shiftKey)
        break
      case 'mark':
        c.fx.markMove(G, pt)
        break
      default:
        break
    }
  }

  function onUp(e: PointerEvent) {
    if (e.pointerType === 'touch' && touch.up(e.pointerId)) return
    endGesture('commit')
  }

  /**
   * Ends the gesture: a release, a second finger, what it holds going
   * away, only looking, another project, the canvas closing. 'commit'
   * keeps what it did, 'cancel' drops it; either way the canvas then
   * shows the scene as it is.
   */
  function endGesture(how: 'commit' | 'cancel') {
    const G = c.G
    if (!G) return
    const keep = how === 'commit'
    // Moves since the last frame count: the edit is the one for the pointer now.
    if (keep && c.stale) c.fx.aim()
    c.stale = false
    // Ended first: the edit sent below may bring a new scene at once.
    c.G = null
    d.el.classList.remove('is-panning')
    d.mq.style.display = 'none'
    switch (G.type) {
      case 'tap':
        if (keep && !G.moved) tapped(G)
        break
      case 'mark':
        c.fx.markEnd(G, keep)
        break
      case 'drag':
      case 'fdrag':
      case 'resize':
      case 'move':
      case 'size':
      case 'rotate':
        c.fx.editEnd(G, keep)
        c.fx.show()
        // Pictures made bigger may want their full files now.
        c.fx.sharpen()
        break
      case 'pinch':
        c.fx.cameraChanged()
        break
      default:
        break
    }
    c.fx.invalidate()
  }

  function tapped(G: TapGesture) {
    const n = G.node?.dead ? null : G.node
    if (n?.status === 'ready' && pickPress(n)) return
    if (G.title && c.frames.has(G.title)) c.fx.setSel([G.title])
    else select(G.obj ?? n?.id ?? null, G.shift)
  }

  function hoverCheck(e: PointerEvent) {
    const t = elOf(e.target)
    const ne = t?.closest<HTMLElement>('.bd-cv-node, .bd-cv-obj') ?? null
    const te = ne ? null : (t?.closest<HTMLElement>('[data-cv-title]') ?? null)
    const id = ne?.dataset.cvId ?? null
    const gid = te?.dataset.cvTitle ?? null
    if (id === c.hoverId && gid === c.hoverG) return
    c.hoverId = id
    c.hoverG = gid
    c.fx.invalidate()
  }

  return {
    onDown,
    onMove,
    onUp,
    endGesture,
    onWheel: touch.onWheel,
    onGestureStart: touch.onGestureStart,
    onGestureChange: touch.onGestureChange,
    onGestureEnd: touch.onGestureEnd,
  }
}

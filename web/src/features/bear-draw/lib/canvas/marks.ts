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
import { rotateVector } from '../scene/rotation'
import type { Ctx, MarkGesture, NodeRec } from './context'
import { SVG_NS } from './dom'
import { boxStroke, clamp, finishBox, finishStroke, pathD } from './geometry'
import { markNode, markRec, toWorld } from './query'
import type { Point, UV } from './types'

/*
 * 圈选: red free-hand strokes on a picture, numbered in order. They live in
 * an SVG inside the picture (viewBox 1000 wide), so they move and scale
 * with it; the stroke width is kept near 3 screen px through --bd-cv-sw.
 * They are drafts, not part of the scene: kept in the page's mark store
 * (c.marks) until they are sent.
 */
export function createMarks(c: Ctx) {
  /** The marks drafted on the picture earlier. */
  function loadMarks(n: NodeRec) {
    n.marks = (c.marks.get(n.id) ?? []).map((m, i) => markRec(m, i))
    if (n.marks.length) renderMarks(n)
  }

  function saveMarks(n: NodeRec) {
    c.marks.set(
      n.id,
      n.marks.map((m) => ({
        pts: m.pts.map(([u, v]): UV => [u, v]),
        closed: m.closed,
        note: m.note,
      }))
    )
  }

  function ensureSvg(n: NodeRec): SVGSVGElement {
    let svg = n.svg
    if (!svg) {
      svg = document.createElementNS(SVG_NS, 'svg')
      svg.setAttribute('class', 'bd-cv-marks')
      svg.setAttribute('preserveAspectRatio', 'none')
      svg.setAttribute('aria-hidden', 'true')
      n.el.append(svg)
      n.svg = svg
    }
    svg.setAttribute('viewBox', `0 0 1000 ${(1000 * n.dh) / n.dw}`)
    return svg
  }

  function renderMarks(n: NodeRec) {
    if (!n.marks.length && !n.svg) return
    const svg = ensureSvg(n)
    const vh = (1000 * n.dh) / n.dw
    svg.innerHTML = n.marks
      .map((m) => {
        const d = pathD(m.pts, m.closed, vh)
        const cls = m.closed ? 'bd-cv-mk is-closed' : 'bd-cv-mk'
        return `<path class="bd-cv-mk-halo" d="${d}"/><path class="${cls}" d="${d}"/>`
      })
      .join('')
    c.fx.invalidate()
  }

  function svgPath(cls: string): SVGPathElement {
    const p = document.createElementNS(SVG_NS, 'path')
    p.setAttribute('class', cls)
    return p
  }

  /** The pointer on the picture, its own 0..1 coordinates: turned back first. */
  function uv(n: NodeRec, pt: Point): UV {
    const p = toWorld(c, pt)
    const hw = n.dw / 2
    const hh = n.dh / 2
    const v = rotateVector(
      p.x - n.ax - hw,
      p.y - n.ay - hh,
      -(n.it.rotation ?? 0)
    )
    return [clamp((v.x + hw) / n.dw, 0, 1), clamp((v.y + hh) / n.dh, 0, 1)]
  }

  function startMark(n: NodeRec, pt: Point) {
    if (!c.sel.has(n.id) || c.sel.size !== 1) c.fx.setSel([n.id])
    const svg = ensureSvg(n)
    const halo = svgPath('bd-cv-mk-halo')
    const path = svgPath('bd-cv-mk')
    svg.append(halo, path)
    const from = uv(n, pt)
    c.G = { type: 'mark', n, pts: [from], from, last: pt, path, halo }
    c.fx.invalidate()
  }

  function markMove(G: MarkGesture, pt: Point) {
    if (Math.hypot(pt.x - G.last.x, pt.y - G.last.y) < 2) return
    G.last = pt
    const at = uv(G.n, pt)
    const box = c.markShape === 'box'
    if (box) G.pts = [G.from, at]
    else G.pts.push(at)
    const d = pathD(
      box ? boxStroke(G.from, at) : G.pts,
      box,
      (1000 * G.n.dh) / G.n.dw
    )
    G.path.setAttribute('d', d)
    G.halo.setAttribute('d', d)
  }

  function markEnd(G: MarkGesture, keep: boolean) {
    const n = G.n
    G.path.remove()
    G.halo.remove()
    if (!keep || n.dead) return
    const stroke =
      c.markShape === 'box'
        ? finishBox(G.from, G.pts.at(-1) ?? G.from, n.dw, n.dh, c.cam.s)
        : finishStroke(G.pts, n.dw, n.dh, c.cam.s)
    if (!stroke) {
      renderMarks(n)
      return
    }
    n.marks.push(markRec(stroke, n.marks.length))
    saveMarks(n)
    renderMarks(n)
    c.fx.renderPanel()
  }

  /** Clears the marks of a picture (default: the one being marked). */
  function clearMarks(id?: string) {
    const n = id == null ? markNode(c) : (c.nodes.get(String(id)) ?? null)
    if (!n) return
    // 「清空」 in the panel can be taken back with 撤销; a clear by id is the
    // page's own (the marks were sent)
    c.markCleared =
      id == null && n.marks.length ? { id: n.id, marks: n.marks } : null
    n.marks = []
    saveMarks(n)
    renderMarks(n)
    if (c.tool === 'mark') c.fx.renderPanel()
  }

  /** Takes back the newest mark of the picture being marked. */
  function undoMark() {
    const n = markNode(c)
    if (!n) return
    const cleared = c.markCleared
    if (!n.marks.length && cleared?.id === n.id) {
      n.marks = cleared.marks
    } else if (n.marks.length) {
      n.marks.pop()
    } else {
      return
    }
    c.markCleared = null
    saveMarks(n)
    renderMarks(n)
    c.fx.renderPanel()
  }

  return {
    loadMarks,
    saveMarks,
    renderMarks,
    startMark,
    markMove,
    markEnd,
    clearMarks,
    undoMark,
  }
}

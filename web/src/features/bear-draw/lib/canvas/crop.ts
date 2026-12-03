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
import type { Rect01 } from '../../types'
import { shownPixels } from '../scene/look'
import { rotateVector } from '../scene/rotation'
import type { Corner, Ctx, NodeRec, PictureOpen, PictureTool } from './context'
import { composingKey, h } from './dom'
import { TOOL_ICONS } from './image-tools'
import {
  cameraShowing,
  cropReach,
  local,
  measure,
  pictureBarGap,
  toWorld,
} from './query'
import type { Point } from './types'

/*
 * 裁剪 (T-10 … T-14), loaded when it starts: a box with four corner
 * handles over the picture and a form on its toolbar (返回, ratio, width
 * and height in the picture's pixels, 应用, 取消). Nothing changes until 应用:
 * then the picture's box becomes the part kept (scene/look.ts cropped).
 * The box is in the pixels the picture shows now, as it shows them
 * (mirrored), along its own sides when it is turned. Ported from the
 * replica's studio/crop.js.
 */

/** A part of the shown picture in its pixels (whole numbers). */
export type CropBox = { x: number; y: number; w: number; h: number }

export const CROP_RATIOS = [
  '1:1',
  '3:4',
  '2:3',
  '9:16',
  '4:3',
  '3:2',
  '16:9',
] as const

/** Width over height for a ratio such as 3:4; 0 for 自定义 (none). */
export function ratioOf(value: string): number {
  const m = /^(\d+):(\d+)$/.exec(value)
  return m ? Number(m[1]) / Number(m[2]) : 0
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v))

/**
 * The box at x, y at most maxW × maxH, inside the W × H picture and in
 * whole pixels; with a ratio the width leads (the height when `byHeight`)
 * and the other follows, both shrinking to fit.
 */
export function fitBox(
  W: number,
  H: number,
  ratio: number,
  x: number,
  y: number,
  maxW: number,
  maxH: number,
  byHeight = false
): CropBox {
  let w = clamp(Math.round(maxW), 1, W)
  let hh = clamp(Math.round(maxH), 1, H)
  if (ratio) {
    if (byHeight) w = Math.max(1, Math.round(hh * ratio))
    else hh = Math.max(1, Math.round(w / ratio))
    if (hh > H) {
      hh = H
      w = Math.max(1, Math.round(hh * ratio))
    }
    if (w > W) {
      w = W
      hh = Math.max(1, Math.round(w / ratio))
    }
  }
  return {
    x: clamp(Math.round(x), 0, W - w),
    y: clamp(Math.round(y), 0, H - hh),
    w,
    h: hh,
  }
}

/** A ratio picked: the box keeps its centre and shrinks to it. */
export function ratioBox(
  box: CropBox,
  W: number,
  H: number,
  ratio: number
): CropBox {
  if (!ratio) return box
  const w = Math.min(box.w, Math.max(1, Math.round(box.h * ratio)))
  const hh = Math.max(1, Math.round(w / ratio))
  return fitBox(
    W,
    H,
    ratio,
    box.x + (box.w - w) / 2,
    box.y + (box.h - hh) / 2,
    w,
    hh
  )
}

/**
 * What a press does: a corner resizes from the opposite one, inside the
 * box moves it (unless it is the whole picture), elsewhere draws anew.
 */
export type CropDrag = {
  kind: 'corner' | 'move' | 'draw'
  /** The fixed corner, or where the press was (picture pixels). */
  anchor: Point
  origin: CropBox
}

export function startDrag(
  box: CropBox,
  W: number,
  H: number,
  at: Point,
  corner: Corner | null,
  inside: boolean
): CropDrag {
  if (corner) {
    return {
      kind: 'corner',
      anchor: {
        x: corner.endsWith('w') ? box.x + box.w : box.x,
        y: corner.startsWith('n') ? box.y + box.h : box.y,
      },
      origin: box,
    }
  }
  const whole = box.w >= W && box.h >= H
  return { kind: inside && !whole ? 'move' : 'draw', anchor: at, origin: box }
}

/** The box with the pointer at `p` (picture pixels) during a drag. */
export function dragBox(
  drag: CropDrag,
  p: Point,
  W: number,
  H: number,
  ratio: number
): CropBox {
  const { anchor, origin, kind } = drag
  if (kind === 'move') {
    return fitBox(
      W,
      H,
      0,
      origin.x + p.x - anchor.x,
      origin.y + p.y - anchor.y,
      origin.w,
      origin.h
    )
  }
  const left = p.x < anchor.x
  const up = p.y < anchor.y
  const maxW = left ? anchor.x : W - anchor.x
  const maxH = up ? anchor.y : H - anchor.y
  let dw = Math.max(1, Math.abs(p.x - anchor.x))
  let dh = Math.max(1, Math.abs(p.y - anchor.y))
  if (ratio) {
    dw = Math.max(
      1,
      Math.min(
        maxW,
        Math.round(maxH * ratio),
        Math.max(dw, Math.round(dh * ratio))
      )
    )
    dh = Math.max(1, Math.round(dw / ratio))
  }
  return fitBox(
    W,
    H,
    ratio,
    left ? anchor.x - dw : anchor.x,
    up ? anchor.y - dh : anchor.y,
    dw,
    dh
  )
}

/**
 * A point on the canvas (world) as a pixel of the picture as it shows:
 * read along the picture's own sides when it is turned, kept inside it.
 */
export function pictureSpot(
  box: { x: number; y: number; w: number; h: number; rotation?: number },
  at: Point,
  W: number,
  H: number
): Point {
  const d = rotateVector(
    at.x - (box.x + box.w / 2),
    at.y - (box.y + box.h / 2),
    -(box.rotation ?? 0)
  )
  return {
    x: clamp(Math.round((0.5 + d.x / box.w) * W), 0, W),
    y: clamp(Math.round((0.5 + d.y / box.h) * H), 0, H),
  }
}

/** The box as a part of the shown picture (0..1). */
export const regionOf = (box: CropBox, W: number, H: number): Rect01 => ({
  x: box.x / W,
  y: box.y / H,
  w: box.w / W,
  h: box.h / H,
})

const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']

export function cropSession(
  c: Ctx,
  n: NodeRec,
  open: PictureOpen,
  apply: (region: Rect01) => void
): PictureTool {
  const L = c.L
  const { w: W, h: H } = shownPixels(open.seen)
  let box: CropBox = { x: 0, y: 0, w: W, h: H }
  let drag: CropDrag | null = null
  // The finger or button that began it: another one neither moves nor ends it.
  let held = -1

  const overlay = h('div', 'bd-cv-crop')
  overlay.setAttribute('role', 'group')
  overlay.setAttribute('aria-label', L.cropArea)
  // The shade outside the box stops at the picture's edges; the box's
  // lines and handles do not, so that a whole handle shows and takes a
  // press.
  const shade = h('div', 'bd-cv-crop-shade')
  const mask = h('div', 'bd-cv-crop-mask')
  mask.append(shade)
  const sel = h('div', 'bd-cv-crop-sel')
  for (const k of CORNERS) {
    const hd = h('span', `bd-cv-crop-hd is-${k}`)
    hd.dataset.corner = k
    sel.append(hd)
  }
  overlay.append(mask, sel)
  n.el.append(overlay)
  // Above the pictures next to it and the sets' titles, whose edges its
  // handles reach over.
  n.el.classList.add('is-cropping')
  c.d.el.classList.add('is-cropping')

  const form = h('form', 'bd-cv-crop-form')
  form.noValidate = true
  // As on 旋转翻转's bar; here it is 取消.
  const back = h('button', 'bd-cv-tb-btn is-icon')
  back.type = 'button'
  back.title = L.backToTools
  back.setAttribute('aria-label', L.backToTools)
  back.innerHTML = TOOL_ICONS.back
  const title = h('span', 'bd-cv-tb-name')
  title.textContent = L.toolNames.crop
  const ratio = h('select', 'bd-cv-crop-ratio')
  ratio.setAttribute('aria-label', L.cropRatio)
  for (const value of [...CROP_RATIOS, '']) {
    const o = h('option')
    o.value = value
    o.textContent = value || L.custom
    ratio.append(o)
  }
  ratio.value = ''
  const field = (prefix: string, label: string, max: number) => {
    const wrap = h('label', 'bd-cv-crop-field')
    const input = h('input')
    input.type = 'number'
    input.min = '1'
    input.max = String(max)
    input.step = '1'
    input.inputMode = 'numeric'
    input.setAttribute('aria-label', label)
    const tag = h('span')
    tag.textContent = prefix
    wrap.append(tag, input)
    return { wrap, input }
  }
  const fw = field('W', L.cropWidth, W)
  const fh = field('H', L.cropHeight, H)
  const submit = h('button', 'bd-cv-tb-btn is-text is-primary')
  submit.type = 'submit'
  submit.textContent = L.apply
  const cancel = h('button', 'bd-cv-tb-btn is-text')
  cancel.type = 'button'
  cancel.textContent = L.cancel
  // 应用 and 取消 wrap onto another row together.
  const last = h('span', 'bd-cv-crop-end')
  last.append(submit, cancel)
  form.append(back, title, ratio, fw.wrap, fh.wrap, last)

  const lock = () => ratioOf(ratio.value)

  function render() {
    const at = {
      left: `${(100 * box.x) / W}%`,
      top: `${(100 * box.y) / H}%`,
      width: `${(100 * box.w) / W}%`,
      height: `${(100 * box.h) / H}%`,
    }
    Object.assign(sel.style, at)
    Object.assign(shade.style, at)
    fw.input.value = String(box.w)
    fh.input.value = String(box.h)
  }

  /** A number typed in a field, if it is one (whole pixels, at least 1). */
  const typed = (input: HTMLInputElement) => {
    const v = Number(input.value)
    return input.value.trim() && Number.isFinite(v) && v >= 1 ? v : null
  }

  /** The fields' numbers, if they differ from the box (Enter before change). */
  function readFields() {
    const w = typed(fw.input)
    const hh = typed(fh.input)
    if (w !== null && w !== box.w) {
      box = fitBox(W, H, lock(), box.x, box.y, w, box.h)
    } else if (hh !== null && hh !== box.h) {
      box = fitBox(W, H, lock(), box.x, box.y, box.w, hh, true)
    }
  }

  ratio.addEventListener('change', () => {
    box = ratioBox(box, W, H, lock())
    render()
  })
  /** A field's number taken: the box resizes, a locked ratio sets the other side. */
  const take = {
    w: () => {
      const w = typed(fw.input)
      if (w !== null) box = fitBox(W, H, lock(), box.x, box.y, w, box.h)
      render()
    },
    h: () => {
      const hh = typed(fh.input)
      if (hh !== null) {
        box = fitBox(W, H, lock(), box.x, box.y, box.w, hh, true)
      }
      render()
    },
  }
  for (const [input, done] of [
    [fw.input, take.w],
    [fh.input, take.h],
  ] as const) {
    input.addEventListener('change', done)
    // Enter takes the number and the form stays; only 应用 crops.
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || composingKey(e)) return
      e.preventDefault()
      done()
    })
  }
  for (const b of [back, cancel]) {
    b.addEventListener('click', () => open.end())
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    readFields()
    // The whole picture: nothing to crop, and no step of 撤销.
    if (box.x === 0 && box.y === 0 && box.w === W && box.h === H) {
      open.end()
      return
    }
    apply(regionOf(box, W, H))
  })

  /** Where the pointer is on the picture, as it is drawn now. */
  function spot(e: PointerEvent): Point {
    measure(c)
    const at = toWorld(c, local(c, e))
    const r = { x: n.ax, y: n.ay, w: n.dw, h: n.dh, rotation: n.it.rotation }
    return pictureSpot(r, at, W, H)
  }

  /** A press starts a drag of the box (startDrag); false while one runs. */
  function begin(e: PointerEvent, corner: Corner | null, inside: boolean) {
    if (e.button !== 0 || drag) return false
    e.preventDefault()
    drag = startDrag(box, W, H, spot(e), corner, inside)
    held = e.pointerId
    try {
      overlay.setPointerCapture(e.pointerId)
    } catch {
      // The pointer may already be gone.
    }
    return true
  }

  overlay.addEventListener('pointerdown', (e) => {
    // The canvas does not see it: no drag of the picture, no selection.
    e.stopPropagation()
    const t = e.target instanceof Element ? e.target : null
    const corner = CORNERS.find(
      (k) => k === t?.closest<HTMLElement>('[data-corner]')?.dataset.corner
    )
    begin(e, corner ?? null, !!t && sel.contains(t))
  })
  overlay.addEventListener('pointermove', (e) => {
    e.stopPropagation()
    if (!drag || e.pointerId !== held) return
    box = dragBox(drag, spot(e), W, H, lock())
    render()
  })
  const end = (e: PointerEvent) => {
    e.stopPropagation()
    if (e.pointerId !== held) return
    drag = null
    held = -1
    try {
      overlay.releasePointerCapture(e.pointerId)
    } catch {
      // Not captured.
    }
  }
  overlay.addEventListener('pointerup', end)
  overlay.addEventListener('pointercancel', end)
  // A double click would zoom to the picture.
  overlay.addEventListener('dblclick', (e) => e.stopPropagation())

  /**
   * Once the form is on the toolbar: the picture moved (zoomed out if it
   * must) so that the form fits under it and every handle is on the
   * canvas, clear of it. The tool showing its picture, not an edit (the
   * camera rule of reconcile.ts is about edits).
   */
  function reveal() {
    const reach = cropReach(c)
    const top = 8 + reach
    const bottom = c.H - 72 - c.d.tb.offsetHeight - pictureBarGap(c)
    const to = cameraShowing(
      c,
      n.id,
      { x: top, y: top, w: c.W - 2 * top, h: bottom - top },
      false
    )
    if (!to) return
    c.fitTarget = null
    c.fx.animateCam(to)
  }

  render()

  return {
    bar: form,
    // Off the picture, too, a drag draws a new box (T-13).
    press: (e) => begin(e, null, false),
    focus: () => {
      ratio.focus({ preventScroll: true })
      reveal()
    },
    place: () => {
      // Lines and handles keep their screen size at any zoom.
      overlay.style.setProperty('--bd-cv-k', String(1 / c.cam.s))
    },
    close: () => {
      overlay.remove()
      n.el.classList.remove('is-cropping')
      c.d.el.classList.remove('is-cropping')
      form.remove()
    },
  }
}

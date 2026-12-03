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
import { pictureBlob } from '../export'
import { rasterPlan } from '../raster-plan'
import { isEdited, pictureLook } from '../scene/look'
import type { CompareSide, CompareState, Ctx, NodeRec } from './context'
import { elOf, esc, focusEl, h, nothingFocused, reduced } from './dom'
import { clamp } from './geometry'
import { ICONS } from './icons'
import { ticket } from './query'

/*
 * 对比 two pictures over the canvas, each as it looks there (cropped,
 * adjusted, mirrored, turned); 对比原图's original as it was drawn. A
 * slider when they have the same shape (drag the line, ← → nudge), side
 * by side otherwise. The focus goes into it when it opens and back to
 * what opened it when it closes.
 */

const SLIDER_KEYS: Record<string, number> = {
  ArrowLeft: -0.05,
  ArrowDown: -0.05,
  ArrowRight: 0.05,
  ArrowUp: 0.05,
  PageDown: -0.2,
  PageUp: 0.2,
}

function setDivider(box: HTMLElement, p: number) {
  box.style.setProperty('--bd-cv-p', `${p * 100}%`)
  box.setAttribute('aria-valuenow', String(Math.round(p * 100)))
}

export function createCompare(c: Ctx) {
  function bar(A: NodeRec, B: NodeRec, same: boolean): string {
    const L = c.L
    const names = `<span class="bd-cv-cmp-names"><i>A</i>${esc(A.it.label || 'A')}<i>B</i>${esc(B.it.label || 'B')}</span>`
    const seg = same
      ? `<div class="bd-cv-seg" role="radiogroup" aria-label="${esc(L.compareView)}"><button type="button" role="radio" data-m="slide">${esc(L.slide)}</button><button type="button" role="radio" data-m="side">${esc(L.sideBySide)}</button></div>`
      : ''
    const close = `<button type="button" class="bd-cv-cmp-x" title="${esc(L.closeTip)}" aria-label="${esc(L.closeCompare)}">${ICONS.x}</button>`
    return `<div class="bd-cv-cmp-bar"><b>${esc(L.compare)}</b>${names}${seg}${close}</div>`
  }

  /** Shown as it looks, not as its file: it was changed on the canvas. */
  const looks = (n: NodeRec) => isEdited(pictureLook(n.it))

  const revoke = (urls: readonly string[]) => {
    for (const url of urls) URL.revokeObjectURL(url)
  }

  /** Comparisons fading out, each by what takes it away. */
  const leaving = new Set<() => void>()

  /** Its full file, at the file's size. */
  const asFile = (n: NodeRec, src: string): CompareSide => ({
    src,
    ...n.it.natural,
  })

  /**
   * What one side shows: its full file, or a file of how it looks
   * (pictureBlob, at the size its plan draws), whose URL goes into `made`;
   * null when it can't be read.
   */
  async function sideOf(
    n: NodeRec,
    asDrawn: boolean,
    made: string[]
  ): Promise<CompareSide | null> {
    if (asDrawn || !looks(n)) {
      const src = n.full ?? (await c.fx.fullUrl(n))
      return src ? asFile(n, src) : null
    }
    const blob = await pictureBlob(n.it).catch(() => null)
    if (!blob) return null
    const src = URL.createObjectURL(blob)
    made.push(src)
    const { w, h } = n.it.natural
    const plan = rasterPlan(pictureLook(n.it), w, h)
    return { src, w: plan.width, h: plan.height }
  }

  /**
   * Opens 对比 once both pictures are read; false (and a toast unless
   * `quiet`) when either is not a finished picture on the canvas.
   * `original`: `a` is 对比原图's original, shown as it was drawn.
   */
  function compare(
    a: string,
    b: string,
    quiet = false,
    original = false
  ): boolean {
    const A = c.nodes.get(String(a))
    const B = c.nodes.get(String(b))
    if (!A || !B) return false
    if (A.it.status !== 'ready' || B.it.status !== 'ready') {
      if (!quiet) c.fx.toast(c.L.bothReady)
      return false
    }
    // Kept across a comparison that replaces another.
    const at = document.activeElement
    const opener =
      c.cmp?.el.contains(at) ||
      !(at instanceof HTMLElement) ||
      !c.d.el.contains(at)
        ? (c.cmp?.opener ?? null)
        : at
    const plain = (original || !looks(A)) && !looks(B)
    if (plain && A.full && B.full) {
      open(A, B, asFile(A, A.full), asFile(B, B.full), opener, [])
      return true
    }
    const ask = {}
    c.cmpAsk = ask
    const ok = ticket(c, () => c.cmpAsk === ask && !A.dead && !B.dead)
    const made: string[] = []
    void Promise.all([sideOf(A, original, made), sideOf(B, false, made)]).then(
      ([sa, sb]) => {
        const still = ok()
        if (still) c.cmpAsk = null
        if (still && sa && sb) open(A, B, sa, sb, opener, made)
        else revoke(made)
      }
    )
    return true
  }

  function open(
    A: NodeRec,
    B: NodeRec,
    a: CompareSide,
    b: CompareSide,
    opener: HTMLElement | null,
    made: string[]
  ) {
    closeCompare(true)
    c.fx.closeMenu()
    c.fx.cancelPick()
    const ra = a.w / a.h
    const rb = b.w / b.h
    const same = Math.abs(ra - rb) / ra < 0.02
    const el = h('div', 'bd-cv-cmp')
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-label', c.L.compareTitle)
    el.innerHTML = `${bar(A, B, same)}<div class="bd-cv-cmp-stage"></div><div class="bd-cv-cmp-hint"></div>`
    c.d.ui.append(el)
    const cm: CompareState = {
      el,
      A,
      B,
      a,
      b,
      made,
      same,
      mode: same ? 'slide' : 'side',
      p: 0.5,
      opener,
    }
    c.cmp = cm
    el.addEventListener('pointerdown', (e) => {
      const t = elOf(e.target)
      if (t === el || t?.classList.contains('bd-cv-cmp-stage')) closeCompare()
    })
    el.querySelector('.bd-cv-cmp-x')?.addEventListener('click', () =>
      closeCompare()
    )
    const modes = [...el.querySelectorAll<HTMLElement>('[data-m]')]
    const pickMode = (btn: HTMLElement) => {
      cm.mode = btn.dataset.m === 'side' ? 'side' : 'slide'
      renderCompare()
    }
    for (const btn of modes) btn.addEventListener('click', () => pickMode(btn))
    // A radio group: one Tab stop, the arrows move and choose.
    el.querySelector('.bd-cv-seg')?.addEventListener('keydown', (e) => {
      const ev = e as KeyboardEvent
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[
        ev.key
      ]
      const at = modes.indexOf(document.activeElement as HTMLElement)
      if (!step || at < 0) return
      ev.preventDefault()
      const next = modes[(at + step + modes.length) % modes.length]
      pickMode(next)
      focusEl(next)
    })
    renderCompare()
    // The slider first (← → nudge it, as the hint says), else the controls.
    focusEl(
      el.querySelector<HTMLElement>('[role="slider"]') ??
        el.querySelector<HTMLElement>('[aria-checked="true"]') ??
        el.querySelector<HTMLElement>('.bd-cv-cmp-x')
    )
    c.d.tb.classList.remove('is-on')
    c.fx.invalidate()
  }

  function renderSlide(
    cm: CompareState,
    stage: HTMLElement,
    sw: number,
    sh: number
  ) {
    const { A, B } = cm
    const r = cm.a.w / cm.a.h
    let bw = sw
    let bh = bw / r
    if (bh > sh) {
      bh = sh
      bw = bh * r
    }
    const L = c.L
    stage.innerHTML = `<div class="bd-cv-cmp-box" style="width:${bw}px;height:${bh}px;--bd-cv-p:${cm.p * 100}%" tabindex="0" role="slider" aria-label="${esc(L.divider)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(cm.p * 100)}"><img class="bd-cv-cmp-b" alt="" draggable="false" src="${esc(cm.b.src)}"><img class="bd-cv-cmp-a" alt="" draggable="false" src="${esc(cm.a.src)}"><span class="bd-cv-cmp-tag is-a">A · ${esc(A.it.label)}</span><span class="bd-cv-cmp-tag is-b">B · ${esc(B.it.label)}</span><div class="bd-cv-cmp-line"></div><div class="bd-cv-cmp-knob">${ICONS.chevL}${ICONS.chevR}</div></div>`
    const box = stage.firstElementChild
    if (!(box instanceof HTMLElement)) return
    const setP = (clientX: number) => {
      const rr = box.getBoundingClientRect()
      if (!rr.width) return
      cm.p = clamp((clientX - rr.left) / rr.width, 0, 1)
      setDivider(box, cm.p)
    }
    box.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      try {
        box.setPointerCapture(e.pointerId)
      } catch {
        // The pointer may already be gone.
      }
      box.classList.add('is-drag')
      setP(e.clientX)
    })
    box.addEventListener('pointermove', (e) => {
      if (box.hasPointerCapture(e.pointerId)) setP(e.clientX)
    })
    box.addEventListener('pointerup', () => box.classList.remove('is-drag'))
    box.addEventListener('keydown', (e) => {
      let p = cm.p + (SLIDER_KEYS[e.key] ?? Number.NaN)
      if (e.key === 'Home') p = 0
      else if (e.key === 'End') p = 1
      if (Number.isNaN(p)) return
      e.preventDefault()
      cm.p = clamp(p, 0, 1)
      setDivider(box, cm.p)
    })
  }

  function renderSide(
    cm: CompareState,
    stage: HTMLElement,
    sw: number,
    sh: number
  ) {
    const half = (sw - 24) / 2
    const fig = (n: NodeRec, side: CompareSide, k: string) => {
      const { src, w: nw, h: nh } = side
      const r = nw / nh
      let w = half
      let hh = w / r
      if (hh > sh - 28) {
        hh = sh - 28
        w = hh * r
      }
      return `<figure class="bd-cv-cmp-fig"><div class="bd-cv-cmp-img" style="width:${w}px;height:${hh}px"><img alt="" draggable="false" src="${esc(src)}"></div><figcaption><i>${k}</i>${esc(n.it.label)} <span>${nw} × ${nh}</span></figcaption></figure>`
    }
    stage.innerHTML = `<div class="bd-cv-cmp-side">${fig(cm.A, cm.a, 'A')}${fig(cm.B, cm.b, 'B')}</div>`
  }

  function renderCompare() {
    const cm = c.cmp
    if (!cm) return
    for (const b of cm.el.querySelectorAll<HTMLElement>('[data-m]')) {
      const on = b.dataset.m === cm.mode
      b.classList.toggle('is-on', on)
      b.setAttribute('aria-checked', String(on))
      b.tabIndex = on ? 0 : -1
    }
    const stage = cm.el.querySelector<HTMLElement>('.bd-cv-cmp-stage')
    const hint = cm.el.querySelector('.bd-cv-cmp-hint')
    if (!stage || !hint) return
    // The bar sits lower when the host covers the top (--bd-cv-inset-top).
    const inset = getComputedStyle(c.d.el).getPropertyValue('--bd-cv-inset-top')
    const lower = Math.max(0, (Number.parseFloat(inset) || 16) - 16)
    const sw = Math.max(120, c.W - 96)
    const sh = Math.max(120, c.H - 150 - lower)
    hint.textContent = cm.mode === 'slide' ? c.L.slideHint : c.L.escClose
    if (cm.mode === 'slide') renderSlide(cm, stage, sw, sh)
    else renderSide(cm, stage, sw, sh)
  }

  /** Closes 对比, or takes back one still reading its pictures. */
  function closeCompare(instant?: boolean) {
    c.cmpAsk = null
    const cm = c.cmp
    if (!cm) return
    c.cmp = null
    if (cm.el.contains(document.activeElement) || nothingFocused()) {
      giveFocusBack(cm.opener)
    }
    const gone = () => {
      leaving.delete(gone)
      cm.el.remove()
      revoke(cm.made)
    }
    if (instant || reduced()) {
      gone()
    } else {
      cm.el.classList.add('is-out')
      leaving.add(gone)
      c.fx.later(gone, 180)
    }
    c.tbKey = ''
    c.fx.invalidate()
  }

  /** The canvas goes: 对比, and those fading out, let their files go now. */
  function dropCompare() {
    c.cmpAsk = null
    const cm = c.cmp
    c.cmp = null
    if (cm) revoke(cm.made)
    for (const gone of leaving) gone()
  }

  /**
   * To the button that opened the comparison, or the canvas when it is
   * gone. A picture-toolbar button comes back once the toolbar shows again.
   */
  function giveFocusBack(opener: HTMLElement | null) {
    const act = opener?.closest('.bd-cv-tb') ? opener.dataset.act : undefined
    if (act) c.tbFocus = act
    const shown = opener?.isConnected && !opener.closest('[hidden]')
    focusEl(shown && !act ? opener : c.d.el)
  }

  return { compare, renderCompare, closeCompare, dropCompare }
}

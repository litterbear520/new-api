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
import type { AdjustKey, Adjustments } from '../../types'
import { adjustPixels, automaticAdjustments } from '../image-adjust'
import { drawLook, ON_CANVAS } from '../picture-raster'
import {
  ADJUST_GROUPS,
  adjustmentsOf,
  lowestOf,
  sameAdjustments,
} from '../scene/adjustments'
import { WHOLE } from '../scene/look'
import { keepPreview } from './adjusted'
import type { Ctx, NodeRec, PictureOpen, PictureTool } from './context'
import { esc, h, report } from './dom'
import { BARS_BOTTOM } from './geometry'
import { ICONS } from './icons'
import { adjustedKey } from './media'
import { cameraShowing, drawnRect, measure, sRect } from './query'

/*
 * 调色's panel (T-20 … T-27), loaded when it opens: at the canvas's top
 * right, 调色 with 重置, 自动 and 关闭, the four groups' tabs, and their
 * 17 sliders in one scrolling list (a tab scrolls to its group; scrolling
 * lights the group shown). A slider being dragged shows on the picture at
 * once, worked out at most once a frame from its part of the full file at
 * the canvas's size (picture-raster.ts ON_CANVAS); letting go saves the
 * settings, one step of 撤销. Ported from the replica's
 * studio/adjust-panel.js and canvas.js paintAdjustment. What comes back
 * late (the part's pixels, 自动) is dropped once the panel closed, and 自动
 * also once the settings changed since it was asked.
 */

/**
 * The part of a slider's track filled in, as fractions of its range: from
 * 0 to the value, so that a slider at 0 shows none and one that goes from
 * -100 fills from its middle; from its low end when 0 is not in its range.
 */
export function sliderFill(
  min: number,
  max: number,
  value: number
): { from: number; to: number } {
  const at = (v: number) =>
    (Math.min(max, Math.max(min, v)) - min) / (max - min)
  const zero = at(0)
  const v = at(value)
  return { from: Math.min(zero, v), to: Math.max(zero, v) }
}

/**
 * Where a fraction of a slider's range is along its track: under the
 * thumb's centre (canvas.css: a 16 px thumb), the ends at the track's.
 */
function trackAt(f: number): string {
  if (f <= 0) return '0%'
  if (f >= 1) return '100%'
  return `calc(8px + (100% - 16px) * ${f})`
}

/** 自动 reads a copy this many pixels long (T-26). */
const SAMPLE_LONG = 180

type Base = { canvas: HTMLCanvasElement; pixels: ImageData }

export function adjustSession(
  c: Ctx,
  n: NodeRec,
  open: PictureOpen,
  commit: (settings: Adjustments | undefined) => void
): PictureTool {
  const L = c.L
  const seen = open.seen
  const live = open.live
  let settings: Adjustments = { ...seen.adjustments }
  let saved = seen.adjustments
  let automatic = false
  let raf = 0
  /** The settings the next preview draws. */
  let wanted: Adjustments | null = null
  /** Bumps whenever the settings change: a late 自动 for older ones is dropped. */
  let version = 0
  /** What the preview shows now; null while the picture shows itself. */
  let painted: Adjustments | null = null

  const panel = h('aside', 'bd-cv-adjust')
  panel.setAttribute('aria-label', L.toolNames.adjust)
  panel.innerHTML = `<header><strong>${esc(L.toolNames.adjust)}</strong><button type="button" class="bd-cv-adjust-btn" data-adj="reset">${ICONS.undo}<span>${esc(L.adjustReset)}</span></button><button type="button" class="bd-cv-adjust-btn" data-adj="auto" aria-pressed="false">${ICONS.sparkles}<span>${esc(L.adjustAuto)}</span></button><button type="button" class="bd-cv-adjust-btn is-icon" data-adj="close" aria-label="${esc(L.close)}" title="${esc(L.close)}">${ICONS.x}</button></header>`
  const tabs = h('div', 'bd-cv-adjust-tabs')
  const body = h('div', 'bd-cv-adjust-scroll')
  panel.append(tabs, body)
  const headButton = (k: string) => {
    const b = panel.querySelector<HTMLButtonElement>(`[data-adj="${k}"]`)
    if (!b) throw new Error('Adjust panel markup')
    return b
  }
  const reset = headButton('reset')
  const auto = headButton('auto')

  const fields = new Map<
    AdjustKey,
    { input: HTMLInputElement; output: HTMLOutputElement }
  >()
  const tabButtons: HTMLButtonElement[] = []
  const sections: HTMLElement[] = []
  for (const [group, sliders] of ADJUST_GROUPS) {
    const name = L.adjustGroups[group]
    const tab = h('button', 'bd-cv-adjust-tab')
    tab.type = 'button'
    tab.textContent = name
    tabs.append(tab)
    tabButtons.push(tab)
    const section = h('section')
    section.setAttribute('aria-label', name)
    for (const [key] of sliders) {
      const label = L.adjustSliders[key]
      const row = h('label', 'bd-cv-adjust-row')
      const caption = h('span')
      caption.textContent = label
      const output = h('output')
      const input = h('input')
      input.type = 'range'
      input.min = String(lowestOf(key))
      input.max = '100'
      input.step = '1'
      input.setAttribute('aria-label', label)
      input.dataset.adjKey = key
      row.append(caption, output, input)
      section.append(row)
      fields.set(key, { input, output })
    }
    body.append(section)
    sections.push(section)
  }

  /** The panel shows the settings: values, 重置 while any is set, 自动. */
  function refresh() {
    const any = !!adjustmentsOf(settings)
    reset.hidden = !automatic && !any
    auto.setAttribute('aria-pressed', String(automatic))
    for (const [key, { input, output }] of fields) {
      const v = String(settings[key] ?? 0)
      if (input.value !== v) input.value = v
      output.textContent = v
      const fill = sliderFill(lowestOf(key), 100, Number(v))
      input.style.setProperty('--bd-fill-from', trackAt(fill.from))
      input.style.setProperty('--bd-fill-to', trackAt(fill.to))
    }
  }

  function select(index: number) {
    tabButtons.forEach((b, i) =>
      b.setAttribute('aria-pressed', String(i === index))
    )
  }

  /* The preview: the picture's part, adjusted, over its image. */

  const preview = h('canvas', 'bd-cv-adjust-pv')
  const base: Promise<Base | null> = c.fx
    .fullUrl(n)
    .then(async (url) => {
      if (!url || !live()) return null
      const look = {
        crop: seen.crop ?? WHOLE,
        flipX: false,
        flipY: false,
        rotation: 0,
      }
      const canvas = await drawLook(url, look, ON_CANVAS)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx || !live()) {
        canvas.width = 0
        return null
      }
      return {
        canvas,
        pixels: ctx.getImageData(0, 0, canvas.width, canvas.height),
      }
    })
    .catch((err: unknown) => {
      report(err)
      return null
    })

  function hidePreview() {
    painted = null
    preview.remove()
    n.media.classList.remove('is-previewing')
  }

  /** Mirrored as the picture is (its turn is the node's). */
  function mirror() {
    const it = n.it
    preview.style.transform =
      it.flipX || it.flipY
        ? `scale(${it.flipX ? -1 : 1},${it.flipY ? -1 : 1})`
        : ''
  }

  /** Draws the settings over the picture, as they will look. */
  function paint(b: Base, next: Adjustments) {
    if (!live()) return
    // Nothing to show over a picture that shows itself.
    if (!adjustmentsOf(next) && !n.it.adjustments) {
      hidePreview()
      return
    }
    const { width, height } = b.pixels
    if (preview.width !== width) preview.width = width
    if (preview.height !== height) preview.height = height
    const ctx = preview.getContext('2d')
    if (!ctx) return
    const px = new ImageData(
      new Uint8ClampedArray(b.pixels.data),
      width,
      height
    )
    adjustPixels(px, next)
    ctx.putImageData(px, 0, 0)
    mirror()
    if (preview.parentNode !== n.media) n.media.append(preview)
    n.media.classList.add('is-previewing')
    painted = { ...next }
  }

  /**
   * At most one preview a frame (T-25), of the newest settings: while the
   * pixels are still being read, the moves meanwhile make one preview once
   * they are there.
   */
  function schedule() {
    wanted = { ...settings }
    if (raf) return
    raf = requestAnimationFrame(() => {
      void base.then((b) => {
        raf = 0
        const next = wanted
        wanted = null
        if (b && next) paint(b, next)
      })
    })
  }

  /** Saves the settings (one step of 撤销), unless they are saved already. */
  function save() {
    const clean = adjustmentsOf(settings)
    if (sameAdjustments(clean, saved)) return
    saved = clean
    // The preview is the picture as it will show: kept for it.
    const key = clean && adjustedKey({ ...n.it, adjustments: clean })
    const file = n.it.img?.id
    if (
      key &&
      file &&
      painted &&
      sameAdjustments(adjustmentsOf(painted), clean)
    ) {
      keepPreview(key, file, preview)
    }
    commit(clean)
  }

  function update(next: Adjustments, isAuto: boolean) {
    version++
    settings = next
    automatic = isAuto
    refresh()
    schedule()
    save()
  }

  /** 自动's settings from a small copy of the picture's part. */
  async function automaticOf(): Promise<Adjustments> {
    const b = await base
    if (!b) return {}
    const k = Math.min(
      1,
      SAMPLE_LONG / Math.max(b.canvas.width, b.canvas.height)
    )
    const sample = h('canvas')
    sample.width = Math.max(1, Math.round(b.canvas.width * k))
    sample.height = Math.max(1, Math.round(b.canvas.height * k))
    try {
      const ctx = sample.getContext('2d', { willReadFrequently: true })
      if (!ctx) return {}
      ctx.drawImage(b.canvas, 0, 0, sample.width, sample.height)
      const data = ctx.getImageData(0, 0, sample.width, sample.height).data
      return automaticAdjustments(data)
    } finally {
      sample.width = 0
    }
  }

  panel.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null
    const tab = t?.closest<HTMLButtonElement>('.bd-cv-adjust-tab')
    if (tab) {
      const i = tabButtons.indexOf(tab)
      select(i)
      body.scrollTo({ top: sections[i].offsetTop, behavior: 'smooth' })
      return
    }
    switch (t?.closest<HTMLElement>('[data-adj]')?.dataset.adj) {
      case 'reset':
        update({}, false)
        break
      case 'auto':
        if (automatic) {
          update({}, false)
          break
        }
        {
          const asked = version
          void automaticOf().then((found) => {
            if (live() && version === asked) update(found, true)
          })
        }
        break
      case 'close':
        open.end()
        break
      default:
        break
    }
  })
  body.addEventListener('input', (e) => {
    const input = e.target
    if (!(input instanceof HTMLInputElement)) return
    const key = input.dataset.adjKey as AdjustKey | undefined
    if (!key) return
    version++
    settings = { ...settings, [key]: Number(input.value) }
    automatic = false
    refresh()
    schedule()
  })
  // Letting go of a slider (or a key moving it) saves.
  body.addEventListener('change', () => save())
  body.addEventListener('scroll', () => {
    const pos = body.scrollTop + 2
    const end = pos + body.clientHeight >= body.scrollHeight - 1
    let index = 0
    sections.forEach((s, i) => {
      if (s.offsetTop <= pos) index = i
    })
    select(end ? sections.length - 1 : index)
  })
  // The list scrolls; the canvas does not zoom under it.
  panel.addEventListener('wheel', (e) => e.stopPropagation())

  /**
   * The picture where the panel leaves it in view: on narrow cards (the
   * panel a sheet along the bottom) above it, as large as fits; elsewhere
   * beside the panel when the panel covers it. The tool moving the view
   * to show its picture, not an edit: the rule that edits leave the
   * camera alone (reconcile.ts) is not about this.
   */
  function reveal() {
    measure(c)
    const p = panel.getBoundingClientRect()
    const left = p.left - c.rect.left
    const top = p.top - c.rect.top
    const sheet = c.pictureTools
    const r = drawnRect(c, n.id)
    if (!r || !c.W) return
    const on = sRect(c, r.x, r.y, r.w, r.h)
    const covered =
      on.x < left + p.width &&
      on.x + on.w > left &&
      on.y < top + p.height &&
      on.y + on.h > top
    if (!sheet && !covered) return
    // The picture's toolbar goes under it.
    const bar = Math.max(c.tbH, 44) + 24 + 8
    const to = cameraShowing(
      c,
      n.id,
      {
        x: 8,
        y: BARS_BOTTOM + 8,
        w: (sheet ? c.W : left) - 16,
        h: (sheet ? top : c.H - 72) - BARS_BOTTOM - 8 - bar,
      },
      sheet
    )
    if (!to) return
    c.fitTarget = null
    c.fx.animateCam(to)
  }

  refresh()
  select(0)
  c.d.ui.append(panel)
  reveal()
  // The keys go to the panel (Esc closes it).
  tabButtons[0].focus({ preventScroll: true })

  return {
    sync: (it) => {
      // Mirrored again (撤销, another tab): the preview follows at once.
      mirror()
      // 撤销, 重做 or another tab changed the settings: the panel follows.
      if (sameAdjustments(it.adjustments, saved)) return
      version++
      saved = it.adjustments
      settings = { ...it.adjustments }
      automatic = false
      refresh()
      schedule()
    },
    close: () => {
      cancelAnimationFrame(raf)
      hidePreview()
      const focused = panel.contains(document.activeElement)
      panel.remove()
      if (focused) c.d.el.focus({ preventScroll: true })
      void base.then((b) => {
        if (b) b.canvas.width = 0
      })
    },
  }
}

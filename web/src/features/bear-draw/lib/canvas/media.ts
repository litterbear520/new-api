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
import type { ImageItem } from '../../types'
import { adjustmentsText } from '../scene/adjustments'
import { pictureLook, WHOLE } from '../scene/look'
import type { Ctx, NodeRec } from './context'
import { esc, h, reduced, report } from './dom'
import { ICONS } from './icons'
import { nRect, ticket } from './query'
import type { FileSize, NodeStatus, NoteLine } from './types'

/*
 * What a picture shows: the image, the waiting slot (filled by the page's
 * renderPending) or the failed card with 重试. A finished picture comes in
 * over its waiting slot through the page's revealer, or with a blur-in.
 *
 * Files: a finished picture shows once its small copy is read (or the
 * picture, when it has none); until then it waits, and its waiting slot
 * (the page's dots) stays until the picture comes in over it. The full
 * picture is read only when it is wanted: shown big, circled, compared.
 * A read or decode that comes back after the picture changed file, the
 * canvas moved to another project or closed is dropped (ticket).
 *
 * Level of detail: with a thumbnail, a picture shows it until it covers
 * more screen pixels than the thumbnail has; then (once the camera rests)
 * the full picture is decoded off the main thread and swapped in. It never
 * goes back down, so zooming out again costs nothing.
 *
 * 调色: a picture with it shows its part of the file with the settings,
 * worked out once from the full file (adjusted.ts, loaded with the first
 * such picture), instead of the files; until then it shows them as usual.
 */

/** A failed card's line; its link opens in a new tab, not over the canvas. */
export function noteHtml(line: NoteLine): string {
  if (typeof line === 'string') return esc(line)
  const a = `<a href="${esc(line.href)}" target="_blank" rel="noopener" draggable="false">${esc(line.link)}</a>`
  return `${esc(line.before)}${a}${esc(line.after)}`
}

/** The full picture takes over above this many screen px per thumbnail px. */
const SHARPEN_AT = 1.15
/** Before the thumbnail has decoded: its usual long side (draw/lib/images). */
const THUMB_LONG = 640

/**
 * Shows the part of the file the picture crops to, mirrored (scene/look.ts):
 * the image stretches past its box, which clips it, and mirrors about the
 * middle of the part shown. Its turn is the node's. An adjusted picture's
 * image is that part already (data-part).
 */
export function showLook(img: HTMLImageElement, it: ImageItem) {
  const look = pictureLook(it)
  const crop = img.dataset.part ? WHOLE : look.crop
  const { flipX, flipY } = look
  const st = img.style
  const whole = crop === WHOLE
  st.inset = whole ? '' : 'auto'
  st.left = whole ? '' : `${(-100 * crop.x) / crop.w}%`
  st.top = whole ? '' : `${(-100 * crop.y) / crop.h}%`
  st.width = whole ? '' : `${100 / crop.w}%`
  st.height = whole ? '' : `${100 / crop.h}%`
  const flipped = flipX || flipY
  st.transformOrigin = flipped
    ? `${(crop.x + crop.w / 2) * 100}% ${(crop.y + crop.h / 2) * 100}%`
    : ''
  st.transform = flipped ? `scale(${flipX ? -1 : 1},${flipY ? -1 : 1})` : ''
}

/** 调色's preview over the picture while its panel is open. */
export const PREVIEW = '.bd-cv-adjust-pv'

/** Which adjusted part a picture shows (adjusted.ts); null without 调色. */
export function adjustedKey(it: ImageItem): string | null {
  const { adjustments, crop: r } = pictureLook(it)
  if (!adjustments || !it.img) return null
  return `${it.img.id}|${r.x},${r.y},${r.w},${r.h}|${adjustmentsText(adjustments)}`
}

let adjustedModule: Promise<typeof import('./adjusted')> | null = null
/** One promise, so that uses and releases run in the order asked. */
const adjusted = () => (adjustedModule ??= import('./adjusted'))

/** Waits for the image to decode (or fail), then calls done. */
async function whenDecoded(img: HTMLImageElement, done: () => void) {
  if (typeof img.decode !== 'function') {
    img.addEventListener('load', done, { once: true })
    img.addEventListener('error', done, { once: true })
    return
  }
  try {
    await img.decode()
  } catch {
    // A broken picture still replaces the waiting slot.
  }
  done()
}

/** A finished picture waits as 'pending' until a file of it is read. */
function statusOf(n: NodeRec): NodeStatus {
  const s = n.it.status
  if (s === 'failed' || s === 'stopped') return 'failed'
  return s === 'ready' && (n.thumb || n.full) ? 'ready' : 'pending'
}

export function createMedia(c: Ctx) {
  const fileOf = (it: ImageItem) => it.img?.id ?? null

  /** Is the thumbnail too small for the picture's size on screen? */
  function wantsFull(n: NodeRec): boolean {
    const { w, h } = n.it.natural
    const thumbW = n.thumbW || w * Math.min(1, THUMB_LONG / Math.max(w, h))
    // A cropped picture shows a part of the file across its whole box.
    const fileW = n.dw / (n.it.crop?.w ?? 1)
    const px = fileW * c.cam.s * (window.devicePixelRatio || 1)
    return px > thumbW * SHARPEN_AT
  }

  /** Which file a finished picture should show now. */
  function pick(n: NodeRec): string | null {
    if (n.adj) return n.adj
    const { thumb, full } = n
    if (!thumb || (full && n.shown === full)) return full
    // A project is opening and the camera isn't final: start small.
    if (!full || c.quiet) return thumb
    return wantsFull(n) ? full : thumb
  }

  /** Reads one of the picture's files; null when it is not stored or no longer wanted. */
  function read(
    n: NodeRec,
    file: string | null,
    size: FileSize
  ): Promise<string | null> {
    const load = c.o.loadFile
    if (!file || !load || c.missing.has(file)) return Promise.resolve(null)
    const key = `${file}:${size}`
    n.reading.add(key)
    const ok = ticket(c, () => !n.dead && n.file === file)
    return load(n.it, size)
      .catch(() => null)
      .then((url) => {
        n.reading.delete(key)
        if (!url || !ok()) return null
        if (size === 'thumb') n.thumb ??= url
        else n.full ??= url
        return url
      })
  }

  /** The small copy first, or the picture when there is none. */
  async function readFirst(n: NodeRec) {
    const file = n.file
    if (!file || c.missing.has(file) || !c.o.loadFile) return
    if (n.reading.has(`${file}:thumb`) || n.reading.has(`${file}:full`)) return
    const ok = ticket(c, () => !n.dead && n.file === file)
    const url =
      (await read(n, file, 'thumb')) ??
      (ok() ? await read(n, file, 'full') : null)
    if (!ok()) return
    if (url) refreshPicture(n, false, true)
    else c.missing.add(file)
  }

  function fullUrl(n: NodeRec): Promise<string | null> {
    if (n.full) return Promise.resolve(n.full)
    return read(n, n.file, 'full')
  }

  function hook(n: NodeRec) {
    if (!c.o.onRendered) return
    try {
      c.o.onRendered(n.el, n.it, n.status)
    } catch (err) {
      report(err)
    }
  }

  async function revealOver(
    n: NodeRec,
    img: HTMLImageElement,
    old: Element[],
    ok: () => boolean
  ) {
    try {
      await c.o.revealer?.(n.media, img, old, n.it)
    } catch {
      // The picture is in place either way.
    }
    if (ok()) for (const x of old) x.remove()
  }

  function showImage(n: NodeRec, src: string, animateIn: boolean) {
    const m = n.media
    const token = n.tok
    const ok = ticket(c, () => !n.dead && n.tok === token)
    const img = new Image()
    img.className = 'bd-cv-img'
    img.alt = n.it.label
    img.draggable = false
    img.decoding = 'async'
    if (src === n.adj) img.dataset.part = '1'
    n.want = src
    const done = () => {
      if (!ok()) return
      n.want = null
      n.shown = src
      if (src === n.thumb) n.thumbW = img.naturalWidth
      // The camera may have zoomed in (or come to rest) while it decoded.
      if (src === n.thumb && !c.d.el.classList.contains('is-moving')) {
        queueMicrotask(() => sharpenNode(n))
      }
      n.imgEl = img
      showLook(img, n.it)
      // 调色's preview (adjust-panel.ts) stays over whatever image comes.
      const preview = m.querySelector(`:scope > ${PREVIEW}`)
      m.classList.remove('is-pending', 'is-failed')
      m.classList.add('is-ready')
      const old = [...m.children].filter((x) => x !== preview)
      if (preview) preview.before(img)
      else m.append(img)
      const animate = animateIn && !reduced()
      if (animate && c.o.revealer) {
        void revealOver(n, img, old, ok)
      } else if (animate) {
        img.classList.add('bd-cv-reveal')
        img.addEventListener(
          'animationend',
          () => {
            img.classList.remove('bd-cv-reveal')
            for (const x of old) x.remove()
          },
          { once: true }
        )
      } else {
        for (const x of old) x.remove()
      }
      hook(n)
    }
    img.src = src
    void whenDecoded(img, done)
  }

  function failedCard(n: NodeRec): string {
    const L = c.L
    const label = n.it.label ? `<b>${esc(n.it.label)}</b>` : ''
    const lines = c.o.failedNote?.(n.it) ?? [L.failedNote]
    const why = lines.map((x) => `<span>${noteHtml(x)}</span>`).join('')
    return `<div class="bd-cv-failed"><span class="bd-cv-failed-ic">${ICONS.imageOff}</span>${label}${why}<button type="button" class="bd-cv-retry" data-cv-retry>${ICONS.retry}<span>${esc(L.retry)}</span></button></div>`
  }

  function pendingSlot(n: NodeRec) {
    const m = n.media
    m.className = 'bd-cv-media is-pending'
    const slot = h('div', 'bd-cv-pending-slot')
    m.replaceChildren(h('div', 'bd-cv-shimmer'), slot)
    if (c.o.renderPending) {
      try {
        c.o.renderPending(slot, n.it)
      } catch (err) {
        report(err)
      }
      return
    }
    const label = n.it.label
      ? `<div class="bd-cv-pd-l">${esc(n.it.label)}</div>`
      : ''
    slot.innerHTML = `<div class="bd-cv-pd"><div class="bd-cv-pd-dots"><i></i><i></i><i></i></div><div class="bd-cv-pd-t">${esc(c.L.drawing)}</div>${label}</div>`
  }

  /** Draws the picture's content for its status; `animateIn` brings it in. */
  function renderMedia(n: NodeRec, animateIn: boolean) {
    n.el.dataset.status = n.status
    n.tok += 1
    const src = n.status === 'ready' ? pick(n) : null
    if (src) {
      if (n.shown === src) {
        n.want = null
        hook(n)
        return
      }
      showImage(n, src, animateIn)
      return
    }
    n.shown = null
    n.want = null
    n.imgEl = null
    if (n.status === 'failed') {
      n.media.className = 'bd-cv-media is-failed'
      n.media.innerHTML = failedCard(n)
    } else {
      pendingSlot(n)
    }
    hook(n)
  }

  /**
   * The one way a picture's look changes: its object in the scene changed
   * (status, picture, name, size) or a file of it was read. Works out what
   * it shows now and draws it again when that changed, or when `redraw`
   * says so; a picture that just became ready comes in over its waiting
   * slot when `reveal` is set. Then what depends on it follows (toolbar,
   * 圈选 panel, which file its size on screen wants).
   */
  function refreshPicture(n: NodeRec, redraw: boolean, reveal: boolean) {
    const id = fileOf(n.it)
    const newFile = id !== n.file
    if (newFile) {
      n.file = id
      n.thumb = null
      n.full = null
      n.thumbW = 0
    }
    const url = (size: FileSize) => (id && c.o.fileUrl?.(n.it, size)) || null
    n.thumb ??= url('thumb')
    n.full ??= url('full')
    const prev = n.status
    n.status = statusOf(n)
    if (n.it.status === 'ready' && !n.thumb && !n.full) void readFirst(n)
    // Still waiting (its file not read yet): the slot stays as it is.
    const changed = n.status !== prev || (newFile && n.status === 'ready')
    if (changed || redraw) {
      renderMedia(n, reveal && prev !== 'ready' && n.status === 'ready')
    }
    if (n.status !== prev) {
      c.tbKey = ''
      if (c.tool === 'mark') c.fx.renderPanel()
      c.fx.invalidate()
    }
    if (!c.G && !c.d.el.classList.contains('is-moving')) sharpenNode(n)
    syncAdjusted(n)
  }

  /**
   * A finished picture with 调色 shows its adjusted part once it is worked
   * out; one that no longer has it shows its files again. `gone`: the
   * picture leaves the canvas. When its file leaves (with it, or for
   * another file), every part of that file no picture shows goes, whether
   * or not the picture has 调色 now.
   */
  function syncAdjusted(n: NodeRec, gone = false) {
    const key = !gone && n.status === 'ready' ? adjustedKey(n.it) : null
    const file = gone ? null : (n.it.img?.id ?? null)
    const left = n.adjFile !== file ? n.adjFile : null
    if (left || key) n.adjFile = key ? file : null
    if (key === n.adjKey) {
      if (left) void adjusted().then((m) => m.releaseFile(left))
      return
    }
    const old = n.adjKey
    const shown = n.adj
    n.adjKey = key
    n.adj = null
    if (old) void adjusted().then((m) => m.releaseAdjusted(old))
    if (left) void adjusted().then((m) => m.releaseFile(left))
    if (key) {
      const it = n.it
      const ok = ticket(c, () => !n.dead && n.adjKey === key)
      void adjusted()
        .then((m) => m.useAdjusted(key, it, () => fullUrl(n)))
        .then((url) => {
          if (!url || !ok()) return
          n.adj = url
          renderMedia(n, false)
        })
        .catch(report)
    }
    if (shown && !gone) renderMedia(n, false)
  }

  /** The full picture, if its thumbnail is on screen and looks soft. */
  function sharpenNode(n: NodeRec) {
    if (n.dead || n.status !== 'ready' || !n.thumb || n.shown !== n.thumb) {
      return
    }
    if ((n.full && n.want === n.full) || !wantsFull(n)) return
    const r = nRect(c, n)
    if (r.x > c.W || r.y > c.H || r.x + r.w < 0 || r.y + r.h < 0) return
    if (!n.full) {
      if (!n.reading.has(`${n.file}:full`)) {
        void read(n, n.file, 'full').then((url) => {
          if (url) sharpenNode(n)
        })
      }
      return
    }
    n.tok += 1
    showImage(n, n.full, false)
  }

  /** After the camera rests: full pictures where thumbnails look soft. */
  function sharpen() {
    for (const n of c.nodes.values()) sharpenNode(n)
  }

  return { renderMedia, refreshPicture, fullUrl, sharpen, syncAdjusted }
}

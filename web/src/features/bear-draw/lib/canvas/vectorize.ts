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
import { pictureLook } from '../scene/look'
import { rotatedBox } from '../scene/rotation'
import type { TraceReply, TraceRequest } from '../vector-trace'
import type { Ctx, NodeRec, PictureOpen, PictureTool } from './context'
import { esc, h, report } from './dom'
import { ICONS } from './icons'

/*
 * 矢量化 (T-40 … T-43), loaded when it opens: a dialog with the picture
 * traced into paths (as it looks: cropped, adjusted, mirrored, turned),
 * how it went (正在转成矢量图…, 已生成，共 N 条路径 or why not), 颜色数量
 * 4, 8, 16 or 32 (traced again when changed) and 下载 SVG. The tracing runs in a
 * worker (vector.worker.ts) on at most 768 px and 380 000 px of the
 * picture; closing the dialog ends the worker and lets the preview go.
 * It is a picture tool (image-bar.ts): it closes, too, when the picture
 * goes, changes, waits, is locked, or the canvas only looks or shows
 * another project. Ported from the replica's studio/vectorize.js.
 */

const COLOR_COUNTS = [4, 8, 16, 32] as const

const FOCUSABLE = 'button:not([disabled]), select'

export function vectorize(
  c: Ctx,
  n: NodeRec,
  open: PictureOpen,
  opener: HTMLElement | null
): PictureTool {
  const L = c.L
  const it = open.seen
  const scrim = h('div', 'bd-cv-dlg-scrim')
  const dlg = h('div', 'bd-cv-dlg bd-cv-vector')
  dlg.setAttribute('role', 'dialog')
  dlg.setAttribute('aria-modal', 'true')
  dlg.setAttribute('aria-label', L.toolNames.vectorize)
  const options = COLOR_COUNTS.map(
    (k) => `<option value="${k}"${k === 16 ? ' selected' : ''}>${k}</option>`
  ).join('')
  dlg.innerHTML = `<header class="bd-cv-dlg-head"><div><h2>${esc(L.toolNames.vectorize)}</h2></div><button type="button" class="bd-cv-dlg-btn is-icon" data-dlg="close" aria-label="${esc(L.close)}" title="${esc(L.close)}">${ICONS.x}</button></header><div class="bd-cv-vector-view"><img alt="${esc(L.vectorPreview)}"></div><span class="bd-cv-vector-status" role="status"></span><footer class="bd-cv-dlg-foot"><label><span>${esc(L.colorCount)}</span><select data-dlg="colors">${options}</select></label><button type="button" class="bd-cv-dlg-btn is-primary" data-dlg="download" disabled>${ICONS.download}<span>${esc(L.downloadSvg)}</span></button></footer>`
  scrim.append(dlg)
  const image = dlg.querySelector('img')
  const status = dlg.querySelector<HTMLElement>('[role="status"]')
  const colors = dlg.querySelector<HTMLSelectElement>('[data-dlg="colors"]')
  const download = dlg.querySelector<HTMLButtonElement>('[data-dlg="download"]')
  if (!image || !status || !colors || !download) {
    throw new Error('Vectorize markup')
  }

  let worker: Worker | null = null
  let svg: Blob | null = null
  let previewUrl: string | null = null
  /** Bumps with every tracing; a late answer for an older one is dropped. */
  let revision = 0

  function release() {
    worker?.terminate()
    worker = null
    svg = null
    if (previewUrl) {
      image?.removeAttribute('src')
      URL.revokeObjectURL(previewUrl)
      previewUrl = null
    }
  }

  /** The answer is for the tracing asked last, in the dialog still open. */
  const current = (version: number) => version === revision && open.live()

  function failed(version: number) {
    if (!current(version) || !status) return
    release()
    status.textContent = L.vectorFailed
  }

  /** The SVG the worker made, sized as the picture on the canvas. */
  function done(version: number, reply: TraceReply) {
    if (!current(version) || !image || !status || !download) return
    worker?.terminate()
    worker = null
    if ('error' in reply) {
      status.textContent = L.vectorFailed
      return
    }
    const doc = new DOMParser().parseFromString(reply.svg, 'image/svg+xml')
    const root = doc.documentElement
    if (root.localName !== 'svg') {
      status.textContent = L.vectorFailed
      return
    }
    const box = rotatedBox(it)
    root.setAttribute('width', String(Math.round(box.w)))
    root.setAttribute('height', String(Math.round(box.h)))
    svg = new Blob([new XMLSerializer().serializeToString(root)], {
      type: 'image/svg+xml',
    })
    previewUrl = URL.createObjectURL(svg)
    image.src = previewUrl
    download.disabled = false
    status.textContent = L.vectorPaths(root.querySelectorAll('path').length)
  }

  async function convert() {
    const version = ++revision
    release()
    if (!status || !download || !colors) return
    download.disabled = true
    status.textContent = L.vectorizing
    try {
      const url = await c.fx.fullUrl(n)
      if (!url) throw new Error('No file')
      const { drawLook, TO_TRACE } = await import('../picture-raster')
      const canvas = await drawLook(url, pictureLook(it), TO_TRACE)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      const pixels = ctx?.getImageData(0, 0, canvas.width, canvas.height)
      canvas.width = 0
      if (!current(version)) return
      if (!pixels) throw new Error('No 2D canvas')
      const w = new Worker(new URL('../vector.worker.ts', import.meta.url), {
        type: 'module',
      })
      worker = w
      w.addEventListener('error', () => failed(version))
      w.addEventListener('messageerror', () => failed(version))
      w.addEventListener('message', (e: MessageEvent<TraceReply>) =>
        done(version, e.data)
      )
      const request: TraceRequest = { pixels, colors: Number(colors.value) }
      w.postMessage(request, [pixels.data.buffer])
    } catch (err) {
      report(err)
      failed(version)
    }
  }

  /** Taken away by endPicture: what it made goes. */
  function close() {
    revision++
    release()
    scrim.remove()
    if (opener?.isConnected) opener.focus({ preventScroll: true })
    else c.d.el.focus({ preventScroll: true })
  }

  colors.addEventListener('change', () => void convert())
  download.addEventListener('click', () => {
    if (svg) c.fx.act('save-svg', { svg })
  })
  dlg
    .querySelector('[data-dlg="close"]')
    ?.addEventListener('click', () => open.end())
  scrim.addEventListener('pointerdown', (e) => {
    if (e.target === scrim) open.end()
  })
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      open.end()
      return
    }
    if (e.key === 'Tab') {
      // The focus stays in the dialog.
      const list = [...dlg.querySelectorAll<HTMLElement>(FOCUSABLE)]
      const t = e.target instanceof HTMLElement ? e.target : null
      const at = t ? list.indexOf(t) : -1
      e.preventDefault()
      const step = e.shiftKey ? -1 : 1
      list[(at + step + list.length) % list.length]?.focus()
    }
  })
  scrim.addEventListener('wheel', (e) => e.stopPropagation())

  c.fx.closeMenu()
  c.d.ui.append(scrim)
  colors.focus()
  void convert()
  return { modal: true, close }
}

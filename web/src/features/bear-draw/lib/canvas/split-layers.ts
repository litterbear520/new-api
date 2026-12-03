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
import type { ImageItem, ImageRef } from '../../types'
import {
  type Pixels,
  SPLIT_LIMIT,
  type SplitOutcome,
  splitPixels,
} from '../layer-split'
import { drawLook } from '../picture-raster'
import { pictureLook } from '../scene/look'
import { type SplitPart, splitImage, splitProblem } from '../scene/ops'
import type { SplitRequest } from '../split.worker'
import type { Ctx, NodeRec, PictureOpen, PictureTool } from './context'
import { newObjectId } from './create'
import { report } from './dom'
import { encodePng } from './png-encode'
import { ticket } from './query'

/*
 * 拆分图层 (M-30, M-33), loaded when it is first used. It is a picture
 * tool's session (image-bar.ts) that ends by itself: the picture as it
 * looks before it is turned is drawn at its file's own pixels and split
 * in a worker (layer-split.ts); each layer is stored as a picture of its
 * own (CanvasOptions.storePicture) and the picture gives way to them in
 * one step of 撤销 (ops.ts splitImage), turned as it was, the top one
 * selected. Whatever ends the session first (the picture changed, locked
 * or hidden, only looking, another project) stops it with nothing
 * changed, and a toast says how it ended.
 */

function inWorker(pixels: Pixels): Promise<SplitOutcome> {
  if (typeof Worker !== 'function') return Promise.resolve(splitPixels(pixels))
  const worker = new Worker(new URL('../split.worker.ts', import.meta.url), {
    type: 'module',
  })
  // Not transferred: the page splits them itself if the worker fails.
  const request: SplitRequest = { pixels }
  return new Promise<SplitOutcome>((resolve) => {
    worker.addEventListener('message', (e: MessageEvent<SplitOutcome>) =>
      resolve(e.data)
    )
    const here = () => resolve(splitPixels(pixels))
    worker.addEventListener('error', here)
    worker.addEventListener('messageerror', here)
    worker.postMessage(request)
  }).finally(() => worker.terminate())
}

function canvasOf(p: Pixels): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = p.width
  canvas.height = p.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No 2D canvas')
  const data = ctx.createImageData(p.width, p.height)
  data.data.set(p.data)
  ctx.putImageData(data, 0, 0)
  return canvas
}

async function pngOf(p: Pixels): Promise<Blob> {
  const canvas = canvasOf(p)
  try {
    return await encodePng(canvas)
  } finally {
    canvas.width = 0
  }
}

/**
 * The picture as it looks before it is turned (cropped, mirrored,
 * adjusted), at its file's pixels: its corners are its own, so a plain
 * background reaches them. Too big to split at those pixels: null.
 */
async function pixelsOf(url: string, it: ImageItem): Promise<Pixels | null> {
  const look = { ...pictureLook(it), rotation: 0 }
  const w = Math.round(look.crop.w * it.natural.w)
  const h = Math.round(look.crop.h * it.natural.h)
  if (w > SPLIT_LIMIT.side || h > SPLIT_LIMIT.side) return null
  // Inside the limit the file is drawn at its own pixels; the limit only
  // keeps a file bigger than its stored size from making a huge canvas.
  const canvas = await drawLook(url, look, SPLIT_LIMIT)
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const pixels = ctx?.getImageData(0, 0, canvas.width, canvas.height)
    if (!pixels) throw new Error('No 2D canvas')
    return pixels
  } finally {
    canvas.width = 0
  }
}

/** Splits the picture `n` as it is when the session opens (open.seen). */
export function splitSession(
  c: Ctx,
  n: NodeRec,
  open: PictureOpen
): PictureTool {
  const L = c.L
  const seen = open.seen
  const ok = ticket(c)
  /** How it ended has been told; nothing more is said. */
  let told = false
  /** The edit is being sent: its result tells how it ended. */
  let committing = false

  /** Tells how it ended, once: a toast, or none (in another project, none). */
  function tell(text: string | null) {
    if (told) return
    told = true
    if (text && ok()) c.fx.toast(text, 3200)
    else if (c.d.toastEl.textContent === L.splitting) c.fx.hideToast()
  }

  /** How it ends: what the toast says, or null when the session ended first. */
  async function run(): Promise<string | null> {
    const store = c.o.storePicture
    const url = await c.fx.fullUrl(n)
    if (!store || !url) return L.splitFailed.error
    const pixels = await pixelsOf(url, seen)
    if (!pixels) return L.splitFailed['too-big']
    const out = await inWorker(pixels)
    if (!open.live()) return null
    if (!out.ok) return L.splitFailed[out.reason]
    // Asked before anything is stored, and again by the edit itself.
    const problem = splitProblem(c.scene, n.id, seen, out.layers.length)
    if (problem) return problem === 'full' ? L.tooMany : L.splitStopped.changed
    const imgs: ImageRef[] = []
    for (const layer of out.layers) {
      imgs.push(await store(await pngOf(layer.pixels)))
    }
    if (!open.live()) return null
    const { width: W, height: H } = pixels
    const parts: SplitPart[] = out.layers.map((layer, i) => ({
      id: newObjectId('image'),
      label: i ? L.layerSubject(i) : L.layerBackground,
      img: imgs[i],
      // The first is the background, shown as the picture was (a card, or
      // its clear pixels over the canvas); the subjects always cut out.
      cutout: i > 0 || !!seen.meta.cutout,
      part: {
        x: layer.x / W,
        y: layer.y / H,
        w: layer.pixels.width / W,
        h: layer.pixels.height / H,
      },
    }))
    const groupId = newObjectId('group')
    const top = parts.at(-1)
    committing = true
    const done =
      !!top &&
      c.fx.commit((s) => splitImage(s, n.id, seen, parts, groupId), [top.id])
    if (done) return L.splitDone(parts.length)
    return c.readOnly ? L.splitStopped.readOnly : L.splitStopped.changed
  }

  c.fx.toast(L.splitting, 0)
  run()
    .catch((err: unknown) => {
      report(err)
      return L.splitFailed.error
    })
    .then((text) => {
      if (text !== null) tell(text)
      open.end()
    })
    .catch(report)

  return {
    // Ended before it was done (the picture changed, locked or hidden,
    // only looking, another tool or project): nothing was split.
    close: () => {
      if (committing) return
      if (!ok()) tell(null)
      else tell(c.readOnly ? L.splitStopped.readOnly : L.splitStopped.changed)
    },
  }
}

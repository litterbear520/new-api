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
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'

import type { TFunction } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  type ActionContext,
  runCanvasAction,
} from '../components/canvas/canvas-actions'
import type { CanvasApi } from '../lib/canvas/types'
import { drawLook } from '../lib/picture-raster'
import {
  TRACE_OPTIONS,
  type TraceReply,
  type TraceRequest,
  type Tracer,
} from '../lib/vector-trace'
import type { ImageItem, Project } from '../types'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import {
  control,
  menuItems,
  MORE_TOOLS,
  nextFrame,
  press,
  showing,
} from './canvas-picture-bar.fixture'
import { fakeCanvas } from './canvas-pixels.fixture'

/*
 * 矢量化 (T-40 … T-43): a window with the picture traced into paths by
 * ImageTracer 1.2.6 in a worker, 色彩数量 4, 8, 16 or 32 (16 at first),
 * and 下载 SVG as 「项目名-矢量.svg」 with paths only. The worker is a
 * stand-in here; the last test runs ImageTracer itself.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('../lib/picture-raster', () => ({
  TO_TRACE: { side: 768, pixels: 380_000 },
  drawLook: vi.fn(async () => {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 32
    return c
  }),
}))

/** The stand-in worker: what it was sent, and a way to answer. */
class FakeWorker {
  static made: FakeWorker[] = []
  url: string
  sent: TraceRequest[] = []
  ended = false
  private listeners = new Map<string, Array<(e: unknown) => void>>()
  constructor(url: URL) {
    this.url = String(url)
    FakeWorker.made.push(this)
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn])
  }
  postMessage(message: TraceRequest) {
    this.sent.push(message)
  }
  terminate() {
    this.ended = true
  }
  answer(reply: TraceReply) {
    for (const fn of this.listeners.get('message') ?? []) fn({ data: reply })
  }
  fail() {
    for (const fn of this.listeners.get('error') ?? []) fn(new Event('error'))
  }
}

const SVG = (paths: number) =>
  `<svg viewBox="0 0 64 32" version="1.1" xmlns="http://www.w3.org/2000/svg">${'<path fill="rgb(255,0,0)" d="M 0 0 L 64 0 L 64 32 Z"/>'.repeat(paths)}</svg>`

let urls: Map<string, Blob>
let revoked: string[]

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  localStorage.clear()
  fakeCanvas()
  FakeWorker.made = []
  vi.stubGlobal('Worker', FakeWorker)
  urls = new Map()
  revoked = []
  URL.createObjectURL = vi.fn((blob: Blob) => {
    const url = `blob:v${urls.size}`
    urls.set(url, blob)
    return url
  })
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url)
  })
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

/** A cropped, turned, adjusted picture with 矢量化 open. */
async function vectorizing(over: Partial<ImageItem> = {}) {
  const onAction = vi.fn()
  const it = picture('a', {
    x: 0,
    y: 0,
    w: 400,
    h: 400,
    natural: { w: 800, h: 400 },
    crop: { x: 0.25, y: 0, w: 0.5, h: 1 },
    rotation: 90,
    flipX: true,
    adjustments: { contrast: 20 },
    sized: true,
    ...over,
  })
  const v = showScene(scene([it]), {
    camera: { x: 0, y: 0, s: 0.5 },
    onAction,
  })
  await showing(v.cv, ['a'])
  control(v.cv, MORE_TOOLS).click()
  const before = FakeWorker.made.length
  ;[...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item')]
    .find((b) => b.textContent === 'Vectorize')
    ?.click()
  await waitFor(() => FakeWorker.made.length > before)
  const dlg = () =>
    v.cv.el.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Vectorize"]'
    )
  const status = () => dlg()?.querySelector('[role="status"]')?.textContent
  const colors = () =>
    dlg()?.querySelector<HTMLSelectElement>('select') as HTMLSelectElement
  const download = () =>
    [...(dlg()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (b) => b.textContent === 'Download SVG'
    ) as HTMLButtonElement
  const preview = () => dlg()?.querySelector('img')
  return { ...v, onAction, dlg, status, colors, download, preview }
}

describe('矢量化 (T-40 … T-43)', () => {
  test('it traces the picture as it looks, at most 768 px and 380 000 px, in 16 colours; then N paths and 下载 SVG', async () => {
    const v = await vectorizing()
    expect(v.dlg()?.getAttribute('aria-modal')).toBe('true')
    expect(v.status()).toBe('Vectorizing…')
    expect(v.download().disabled).toBe(true)
    expect(v.colors().value).toBe('16')
    expect([...v.colors().options].map((o) => o.value)).toEqual([
      '4',
      '8',
      '16',
      '32',
    ])
    const [, look, limits] = vi.mocked(drawLook).mock.calls[0]
    expect(look).toEqual({
      crop: { x: 0.25, y: 0, w: 0.5, h: 1 },
      adjustments: { contrast: 20 },
      flipX: true,
      flipY: false,
      rotation: 90,
    })
    expect(limits).toEqual({ side: 768, pixels: 380_000 })
    const w = FakeWorker.made[0]
    expect(w.url).toMatch(/vector\.worker/)
    expect(w.sent).toHaveLength(1)
    expect(w.sent[0].colors).toBe(16)
    expect([w.sent[0].pixels.width, w.sent[0].pixels.height]).toEqual([64, 32])
    w.answer({ svg: SVG(3) })
    expect(v.status()).toBe('Done. Paths: 3')
    expect(v.download().disabled).toBe(false)
    expect(v.preview()?.getAttribute('src')).toBe('blob:v0')
    expect(w.ended).toBe(true)
  })

  test('one path reads as naturally as many: the count stands after the words', async () => {
    const v = await vectorizing()
    FakeWorker.made[0].answer({ svg: SVG(1) })
    expect(v.status()).toBe('Done. Paths: 1')
  })

  test('another 色彩数量: traced again with it; the earlier worker ends and its answer is dropped', async () => {
    const v = await vectorizing()
    const first = FakeWorker.made[0]
    first.answer({ svg: SVG(2) })
    v.colors().value = '4'
    v.colors().dispatchEvent(new Event('change', { bubbles: true }))
    expect(v.status()).toBe('Vectorizing…')
    expect(v.download().disabled).toBe(true)
    // The earlier preview goes.
    expect(revoked).toContain('blob:v0')
    await waitFor(() => FakeWorker.made.length === 2)
    const second = FakeWorker.made[1]
    expect(second.sent[0].colors).toBe(4)
    second.answer({ svg: SVG(5) })
    expect(v.status()).toBe('Done. Paths: 5')
    // A late answer of an older tracing changes nothing.
    first.answer({ svg: SVG(9) })
    expect(v.status()).toBe('Done. Paths: 5')
  })

  test('a failed tracing says so; a new 色彩数量 tries again', async () => {
    const v = await vectorizing()
    FakeWorker.made[0].fail()
    expect(v.status()).toBe('Vectorizing failed. Try another number of colors.')
    expect(v.download().disabled).toBe(true)
    expect(FakeWorker.made[0].ended).toBe(true)
    v.colors().value = '8'
    v.colors().dispatchEvent(new Event('change', { bubbles: true }))
    await waitFor(() => FakeWorker.made.length === 2)
    FakeWorker.made[1].answer({ error: 'out of memory' })
    expect(v.status()).toBe('Vectorizing failed. Try another number of colors.')
  })

  test('closing ends the worker and lets the preview go; Esc closes too', async () => {
    const v = await vectorizing()
    const w = FakeWorker.made[0]
    const close = [
      ...(v.dlg()?.querySelectorAll<HTMLButtonElement>('button') ?? []),
    ].find((b) => b.getAttribute('aria-label') === 'Close')
    close?.click()
    expect(v.dlg()).toBeNull()
    expect(w.ended).toBe(true)
    // An answer after closing changes nothing.
    w.answer({ svg: SVG(1) })
    expect(urls.size).toBe(0)

    const again = await vectorizing()
    const w2 = FakeWorker.made[1]
    w2.answer({ svg: SVG(1) })
    expect(again.preview()?.getAttribute('src')).toBe('blob:v0')
    press('Escape')
    expect(again.dlg()).toBeNull()
    expect(revoked).toContain('blob:v0')
  })

  test('下载 SVG gives the page the SVG: paths only, sized as the picture on the canvas', async () => {
    const v = await vectorizing()
    FakeWorker.made[0].answer({ svg: SVG(2) })
    v.download().click()
    const call = v.onAction.mock.calls.find(([id]) => id === 'save-svg')
    const svg = call?.[1].svg as Blob
    expect(svg.type).toBe('image/svg+xml')
    const text = await svg.text()
    expect(text.match(/<path /g)).toHaveLength(2)
    expect(text).not.toMatch(/<image|data:image/)
    // Turned 90°: 400 × 400 either way.
    expect(text).toMatch(/width="400"/)
    expect(text).toMatch(/height="400"/)
  })

  test('the page saves it as 「项目名-矢量.svg」', () => {
    const saved: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      saved.push(this.download)
    })
    const t = ((k: string) =>
      ({ vector: '矢量', 'Untitled project': '未命名项目' })[k] ??
      k) as unknown as TFunction
    const ctx = (title: string): ActionContext => ({
      project: { id: 'p1', title, scene: scene([]) } as unknown as Project,
      cb: {
        onEdit: vi.fn(),
        onMarked: vi.fn(),
        onUpload: vi.fn(),
        onExport: vi.fn(),
      },
      cv: { toast: vi.fn() } as unknown as CanvasApi,
      t,
      pickFiles: vi.fn(),
    })
    const svg = new Blob(['<svg/>'], { type: 'image/svg+xml' })
    const p = { ids: ['a'], kind: 'image' as const, images: [], svg }
    expect(runCanvasAction(ctx('春季海报'), 'save-svg', p)).toBe(false)
    runCanvasAction(ctx(''), 'save-svg', p)
    expect(saved).toEqual(['春季海报-矢量.svg', '未命名项目-矢量.svg'])
  })

  test('a locked picture: 矢量化 is off', async () => {
    const v = showScene(scene([picture('a', { locked: true })]))
    await showing(v.cv, ['a'])
    control(v.cv, MORE_TOOLS).click()
    await nextFrame()
    expect(menuItems(v.cv)).toContain('Vectorize (off)')
  })
})

describe('ImageTracer 1.2.6 itself', () => {
  test('a small picture of two colours becomes an SVG of paths only', () => {
    // The file as it ships (tests run from web/).
    const file = join(
      process.cwd(),
      'src/features/bear-draw/lib/vendor/imagetracer-1.2.6.js'
    )
    // Loaded as the bundle loads it: CommonJS, the tracer its exports.
    const sandbox: { module: { exports?: Tracer } } = { module: {} }
    runInNewContext(readFileSync(file, 'utf8'), sandbox)
    const tracer = sandbox.module.exports
    if (!tracer?.imagedataToSVG) throw new Error('ImageTracer did not load')
    // 8 × 4: red on the left half, blue on the right.
    const width = 8
    const height = 4
    const data = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        data.set(
          x < 4 ? [255, 0, 0, 255] : [0, 0, 255, 255],
          (y * width + x) * 4
        )
      }
    }
    const pixels = { data, width, height } as unknown as ImageData
    const svg = tracer.imagedataToSVG(pixels, {
      ...TRACE_OPTIONS,
      numberofcolors: 4,
    })
    expect(svg).toMatch(/^<svg /)
    expect(svg).toMatch(/viewBox="0 0 8 4"/)
    expect(svg).toMatch(/<path [^>]*fill="rgb\(255,0,0\)"/)
    expect(svg).toMatch(/<path [^>]*fill="rgb\(0,0,255\)"/)
    expect(svg).not.toMatch(/<image|data:image/)
  })
})

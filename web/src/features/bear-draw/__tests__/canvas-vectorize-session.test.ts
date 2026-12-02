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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { removeItem, setLocked, turnImage } from '../lib/scene/ops'
import type { TraceReply, TraceRequest } from '../lib/vector-trace'
import type { ImageItem, Scene } from '../types'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import { nextFrame, pickTool, showing } from './canvas-picture-bar.fixture'
import { fakeCanvas } from './canvas-pixels.fixture'

/*
 * 矢量化 is a picture tool like 裁剪 and 调色 (image-bar.ts): its window
 * belongs to the picture as it looked when it opened. When the picture is
 * deleted, gets another file, waits, is locked, the canvas only looks,
 * another project opens or the selection changes, the window closes, its
 * worker ends and its preview goes, so that 下载 SVG never saves a
 * picture that is no longer there.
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
  sent: TraceRequest[] = []
  ended = false
  private listeners = new Map<string, Array<(e: unknown) => void>>()
  constructor() {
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
}

const SVG =
  '<svg viewBox="0 0 64 32" xmlns="http://www.w3.org/2000/svg"><path d="M0 0h64v32H0z"/></svg>'

let made: string[] = []
let revoked: string[] = []

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  localStorage.clear()
  fakeCanvas()
  FakeWorker.made = []
  made = []
  revoked = []
  vi.stubGlobal('Worker', FakeWorker)
  URL.createObjectURL = vi.fn(() => {
    const url = `blob:vec-${made.length + 1}`
    made.push(url)
    return url
  })
  URL.revokeObjectURL = vi.fn((u: string) => {
    revoked.push(u)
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

/** 矢量化 open on picture a, its tracing answered (a preview made). */
async function vectorizing(extra: ImageItem[] = []) {
  const v = showScene(scene([picture('a', { x: 0, y: 0 }), ...extra]), {
    camera: { x: 0, y: 0, s: 0.5 },
  })
  await showing(v.cv, ['a'])
  pickTool(v.cv, 'Vectorize')
  await waitFor(() => FakeWorker.made.length > 0)
  const worker = FakeWorker.made[0]
  worker.answer({ svg: SVG })
  const dlg = () =>
    v.cv.el.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Vectorize"]'
    )
  expect(dlg()).not.toBeNull()
  expect(made).toEqual(['blob:vec-1'])
  return { ...v, dlg, worker }
}

const picturesChanged = (s: Scene, fn: (it: ImageItem) => ImageItem) => ({
  ...s,
  items: s.items.map((it) => (it.kind === 'image' ? fn(it) : it)),
})

describe('矢量化 open when the picture or the canvas changes', () => {
  test.each<[string, (v: Awaited<ReturnType<typeof vectorizing>>) => void]>([
    ['the picture deleted', (v) => v.set(removeItem(v.scene(), 'a'))],
    [
      'the picture given another file',
      (v) =>
        v.set(
          picturesChanged(v.scene(), (it) => ({
            ...it,
            img: { id: 'another', w: 800, h: 800 },
          }))
        ),
    ],
    [
      'the picture drawn again (waiting)',
      (v) =>
        v.set(
          picturesChanged(v.scene(), (it) => ({ ...it, status: 'pending' }))
        ),
    ],
    [
      'the picture mirrored by another tab',
      (v) => v.set(turnImage(v.scene(), 'a', { flipX: true })),
    ],
    ['the picture locked', (v) => v.set(setLocked(v.scene(), ['a'], true))],
    ['the canvas only looking', (v) => v.cv.setReadOnly(true)],
    [
      'another project opened',
      (v) => v.cv.reset(scene([picture('other', { x: 0, y: 0 })]), null),
    ],
    ['another picture selected', (v) => v.cv.select(['b'])],
  ])(
    '%s: the window closes, its worker ends, its preview goes',
    async (_name, act) => {
      const v = await vectorizing([picture('b', { x: 1000, y: 0 })])
      act(v)
      await nextFrame()
      expect(v.dlg()).toBeNull()
      expect(v.worker.ended).toBe(true)
      expect(revoked).toEqual(['blob:vec-1'])
    }
  )

  test('another picture changing leaves it open', async () => {
    const v = await vectorizing([picture('b', { x: 1000, y: 0 })])
    v.set(turnImage(v.scene(), 'b', { flipX: true }))
    await nextFrame()
    expect(v.dlg()).not.toBeNull()
    expect(revoked).toEqual([])
  })

  test('a tracing that comes back after the window closed is dropped', async () => {
    const v = showScene(scene([picture('a', { x: 0, y: 0 })]), {
      camera: { x: 0, y: 0, s: 0.5 },
    })
    await showing(v.cv, ['a'])
    pickTool(v.cv, 'Vectorize')
    await waitFor(() => FakeWorker.made.length > 0)
    v.set(removeItem(v.scene(), 'a'))
    FakeWorker.made[0].answer({ svg: SVG })
    await nextFrame()
    expect(made).toEqual([])
    expect(
      v.cv.el.querySelector('[role="dialog"][aria-label="Vectorize"]')
    ).toBeNull()
  })
})

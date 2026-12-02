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

import { useBearDrawStore } from '@/stores/bear-draw-store'

import type { CanvasApi } from '../lib/canvas/types'
import { drawLook } from '../lib/picture-raster'
import type { ImageItem, Item, Scene } from '../types'
import { picture, scene } from './canvas-fixture'
import { closePages, openPage, project } from './canvas-page.fixture'
import { nextFrame, pickTool, showing } from './canvas-picture-bar.fixture'
import { fakeCanvas } from './canvas-pixels.fixture'

/*
 * 调色's pixels on the canvas are object URLs (adjusted.ts). Those no
 * picture shows stay a while for an undo; but once a picture's file leaves
 * the canvas (the picture deleted, given another file, another project
 * opened, the canvas closed), every one made for that file is let go at
 * once: the one shown, those kept for an undo, and the preview 调色 kept
 * when it saved.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
  canvasBlob: async () => new Blob(['png'], { type: 'image/png' }),
}))
const part = async () => {
  const c = document.createElement('canvas')
  c.width = 400
  c.height = 200
  return c
}
vi.mock('../lib/picture-raster', () => ({
  ON_CANVAS: { side: 1200, pixels: 850_000 },
  drawLook: vi.fn(async () => part()),
  adjustedPart: vi.fn(async () => part()),
}))

let made: string[] = []
let revoked: string[] = []

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  fakeCanvas()
  made = []
  revoked = []
  URL.createObjectURL = vi.fn(() => {
    const url = `blob:adjusted-${made.length + 1}`
    made.push(url)
    return url
  })
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url)
  })
  HTMLElement.prototype.scrollTo = vi.fn()
})
afterEach(() => {
  closePages()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** Each test its own file, so that what the canvas keeps does not carry over. */
let files = 0
const fileOf = () => `rel${++files}`

const pictureScene = (over: Partial<ImageItem> = {}): Scene =>
  scene([
    picture('a', {
      x: 100,
      y: 100,
      w: 400,
      h: 200,
      natural: { w: 400, h: 200 },
      img: { id: fileOf(), w: 400, h: 200 },
      ...over,
    }),
  ])

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms))

const pictureImg = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLImageElement>('[data-cv-id="a"] .bd-cv-img')
const leaked = () => made.filter((u) => !revoked.includes(u))

/** Another tab (or the engine) changes picture a; null deletes it. */
const change = (fn: (x: ImageItem) => ImageItem | null) =>
  useBearDrawStore.getState().updateProject('p1', (p) => ({
    ...p,
    scene: {
      ...p.scene,
      items: p.scene.items.flatMap((x): Item[] => {
        if (x.kind !== 'image') return [x]
        const next = fn(x)
        return next ? [next] : []
      }),
    },
  }))

/** Picture a shown with 调色, then with other settings: two bitmaps made. */
async function adjustedTwice() {
  const page = openPage([
    project('p1', pictureScene({ adjustments: { exposure: 10 } })),
  ])
  await waitFor(() => pictureImg(page.cv)?.src === 'blob:adjusted-1')
  change((x) => ({ ...x, adjustments: { exposure: 20 } }))
  await waitFor(() => pictureImg(page.cv)?.src === 'blob:adjusted-2')
  // The first is kept for an undo while the picture is there.
  expect(revoked).toEqual([])
  return page
}

describe('调色 bitmaps when the file leaves the canvas', () => {
  test('the picture deleted: the one shown and the one kept for an undo go', async () => {
    await adjustedTwice()
    change(() => null)
    await waitFor(() => leaked().length === 0)
    expect([...revoked].sort()).toEqual(['blob:adjusted-1', 'blob:adjusted-2'])
  })

  test('the picture given another file: the old file’s bitmaps go', async () => {
    await adjustedTwice()
    change((x) => ({ ...x, img: { id: fileOf(), w: 400, h: 200 } }))
    await waitFor(
      () =>
        revoked.includes('blob:adjusted-1') &&
        revoked.includes('blob:adjusted-2')
    )
  })

  test('reset then delete releases old previews', async () => {
    await adjustedTwice()
    change((x) => ({ ...x, adjustments: undefined }))
    await pause()
    change(() => null)
    await pause()
    expect(leaked()).toEqual([])
  })

  test('reset, then another file: the old file’s bitmaps go', async () => {
    await adjustedTwice()
    change((x) => ({ ...x, adjustments: undefined }))
    await pause()
    change((x) => ({ ...x, img: { id: fileOf(), w: 400, h: 200 } }))
    await pause()
    expect(leaked()).toEqual([])
  })

  test('the canvas closed: every bitmap made goes', async () => {
    await adjustedTwice()
    closePages()
    await waitFor(() => leaked().length === 0)
  })

  test('another project opened: every bitmap made goes', async () => {
    const { cv } = await adjustedTwice()
    cv.reset(scene([picture('z', { x: 0, y: 0 })]), null)
    await waitFor(() => leaked().length === 0)
  })

  test('saved from the panel, then the picture deleted: no bitmap is left, the preview kept at the save included', async () => {
    const { cv } = openPage([
      project('p1', pictureScene({ adjustments: { exposure: 20 } })),
    ])
    await showing(cv, ['a'])
    pickTool(cv, 'Adjust colors')
    await waitFor(
      () => !!cv.el.querySelector('aside[aria-label="Adjust colors"]')
    )
    await waitFor(() => vi.mocked(drawLook).mock.calls.length > 0)
    await waitFor(() => pictureImg(cv)?.src === 'blob:adjusted-1')
    const s = cv.el.querySelector<HTMLInputElement>(
      'input[type="range"][aria-label="Exposure"]'
    )
    if (!s) throw new Error('no slider')
    s.value = '40'
    s.dispatchEvent(new Event('input', { bubbles: true }))
    await nextFrame()
    await pause(0)
    s.dispatchEvent(new Event('change', { bubbles: true }))
    await waitFor(() => pictureImg(cv)?.src === 'blob:adjusted-2')
    change(() => null)
    await waitFor(() => revoked.includes('blob:adjusted-2'))
    await pause(20)
    expect(leaked()).toEqual([])
  })
})

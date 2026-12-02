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
import type { TFunction } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { clearCanvasHistory } from '../components/canvas/canvas-history'
import { connectCanvas } from '../components/canvas/use-canvas-view'
import { image } from '../lib/canvas-model'
import type { CanvasApi } from '../lib/canvas/types'
import { drawLook } from '../lib/picture-raster'
import { turnImage } from '../lib/scene/ops'
import type { ImageItem } from '../types'
import { picture, scene } from './canvas-fixture'
import {
  closePages,
  openPage,
  project,
  redo,
  undo,
} from './canvas-page.fixture'
import {
  control,
  nextFrame,
  pickTool,
  showing,
} from './canvas-picture-bar.fixture'
import { fakeCanvas } from './canvas-pixels.fixture'

/*
 * 调色's panel is a picture tool (image-bar.ts): what it shows and saves
 * follows the picture as it is now. Its preview turns with the picture's
 * mirroring (撤销, another tab), a decode finishing under it does not take
 * it away, and 自动 that comes back late is dropped when the settings
 * changed since it was asked or another project opened.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
  canvasBlob: async () => new Blob(['png'], { type: 'image/png' }),
}))
/** While set, the picture's part (drawLook) waits for it. */
let held: Promise<void> | null = null
const part = async () => {
  const c = document.createElement('canvas')
  c.width = 400
  c.height = 200
  return c
}
vi.mock('../lib/picture-raster', () => ({
  ON_CANVAS: { side: 1200, pixels: 850_000 },
  drawLook: vi.fn(async () => {
    await held
    return part()
  }),
  adjustedPart: vi.fn(async () => part()),
}))

/** drawLook waits until the returned function is called. */
function hold(): () => void {
  let release = () => {}
  held = new Promise<void>((r) => {
    release = r
  })
  return () => {
    held = null
    release()
  }
}

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  fakeCanvas()
  held = null
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:adj-${++n}`)
  URL.revokeObjectURL = vi.fn()
  HTMLElement.prototype.scrollTo = vi.fn()
})
afterEach(() => {
  closePages()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}
const pause = (ms = 0) => new Promise((r) => setTimeout(r, ms))

let files = 0
const pictureScene = (over: Partial<ImageItem> = {}) =>
  scene([
    picture('a', {
      x: 100,
      y: 100,
      w: 400,
      h: 200,
      natural: { w: 400, h: 200 },
      img: { id: `ses${++files}`, w: 400, h: 200 },
      ...over,
    }),
  ])

const it1 = (id = 'p1') => image(findProject(id)?.scene ?? pictureScene(), 'a')
const panel = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('aside[aria-label="Adjust colors"]')
const slider = (cv: CanvasApi, name: string) => {
  const s = [
    ...(panel(cv)?.querySelectorAll<HTMLInputElement>('input[type="range"]') ??
      []),
  ].find((x) => x.getAttribute('aria-label') === name)
  if (!s) throw new Error(`no slider ${name}`)
  return s
}
const panelButton = (cv: CanvasApi, name: string) => {
  const b = [
    ...(panel(cv)?.querySelectorAll<HTMLButtonElement>('button') ?? []),
  ].find((x) => (x.getAttribute('aria-label') ?? x.textContent) === name)
  if (!b) throw new Error(`no button ${name}`)
  return b
}
const preview = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLCanvasElement>('[data-cv-id="a"] .bd-cv-adjust-pv')
const pictureImg = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLImageElement>('[data-cv-id="a"] .bd-cv-img')

/** 调色 open on picture a, its part drawn (unless drawLook is held). */
async function adjusting(cv: CanvasApi) {
  await showing(cv, ['a'])
  pickTool(cv, 'Adjust colors')
  await waitFor(() => !!panel(cv))
  await waitFor(() => vi.mocked(drawLook).mock.calls.length > 0)
  await pause()
}

/** Drags a slider to `value` and shows it (not let go). */
async function drag(cv: CanvasApi, name: string, value: number) {
  const s = slider(cv, name)
  s.value = String(value)
  s.dispatchEvent(new Event('input', { bubbles: true }))
  await nextFrame()
  await pause()
  return s
}

const letGo = (s: HTMLInputElement) =>
  s.dispatchEvent(new Event('change', { bubbles: true }))

describe('调色’s preview and the picture’s mirroring', () => {
  test('mirrored by another tab while a slider shows: the preview is mirrored too', async () => {
    const { cv } = openPage([project('p1', pictureScene())])
    await adjusting(cv)
    await drag(cv, 'Exposure', 40)
    expect(preview(cv)?.style.transform).toBe('')
    useBearDrawStore.getState().updateProject('p1', (p) => ({
      ...p,
      scene: turnImage(p.scene, 'a', { flipX: true }),
    }))
    await nextFrame()
    expect(preview(cv)?.style.transform).toBe('scale(-1,1)')
  })

  test('水平翻转, then 调色 saved, then both taken back with ⌘Z: the preview is not mirrored', async () => {
    const { cv } = openPage([
      project('p1', pictureScene({ adjustments: { glow: 20 } })),
    ])
    await showing(cv, ['a'])
    pickTool(cv, 'Flip and rotate')
    await nextFrame()
    control(cv, 'Flip horizontally').click()
    await nextFrame()
    expect(it1()?.flipX).toBe(true)
    control(cv, 'Back to picture tools').click()
    await nextFrame()
    pickTool(cv, 'Adjust colors')
    await waitFor(() => !!panel(cv))
    await waitFor(() => vi.mocked(drawLook).mock.calls.length > 0)
    await pause()
    letGo(await drag(cv, 'Exposure', 30))
    expect(it1()?.adjustments).toEqual({ glow: 20, exposure: 30 })
    expect(preview(cv)?.style.transform).toBe('scale(-1,1)')
    undo()
    await nextFrame()
    expect(it1()?.adjustments).toEqual({ glow: 20 })
    expect(it1()?.flipX).toBe(true)
    undo()
    await nextFrame()
    expect(it1()?.flipX).toBeUndefined()
    expect(panel(cv)).not.toBeNull()
    expect(preview(cv)?.style.transform ?? '').toBe('')
  })
})

describe('⌘Z with a control of a picture tool focused', () => {
  test('a slider let go keeps the focus: ⌘Z and ⌘⇧Z undo and redo it', async () => {
    const { cv } = openPage([project('p1', pictureScene())])
    await adjusting(cv)
    const s = await drag(cv, 'Exposure', 30)
    s.focus()
    letGo(s)
    expect(it1()?.adjustments).toEqual({ exposure: 30 })
    expect(document.activeElement).toBe(s)
    expect(undo().defaultPrevented).toBe(true)
    await nextFrame()
    expect(it1()?.adjustments).toBeUndefined()
    expect(slider(cv, 'Exposure').value).toBe('0')
    redo()
    await nextFrame()
    expect(it1()?.adjustments).toEqual({ exposure: 30 })
    expect(slider(cv, 'Exposure').value).toBe('30')
  })

  test('裁剪’s ratio list focused: ⌘Z undoes the canvas; in its width field it is the field’s own', async () => {
    const { cv } = openPage([project('p1', pictureScene())])
    await showing(cv, ['a'])
    pickTool(cv, 'Flip and rotate')
    await nextFrame()
    control(cv, 'Flip horizontally').click()
    await nextFrame()
    expect(it1()?.flipX).toBe(true)
    control(cv, 'Back to picture tools').click()
    await nextFrame()
    pickTool(cv, 'Crop')
    await waitFor(() => !!cv.el.querySelector('.bd-cv-crop-form'))
    await nextFrame()
    control<HTMLInputElement>(cv, 'Crop width').focus()
    expect(undo().defaultPrevented).toBe(false)
    await nextFrame()
    expect(it1()?.flipX).toBe(true)
    control<HTMLSelectElement>(cv, 'Crop ratio').focus()
    expect(undo().defaultPrevented).toBe(true)
    await nextFrame()
    expect(it1()?.flipX).toBeUndefined()
  })
})

describe('调色’s preview while the picture under it changes', () => {
  test('the decode of the settings just saved ends during the next drag: the preview stays', async () => {
    const pending: Array<() => void> = []
    HTMLImageElement.prototype.decode = function () {
      if (this.src.startsWith('blob:adj-')) {
        return new Promise<void>((resolve) => pending.push(resolve))
      }
      return Promise.resolve()
    }
    const { cv } = openPage([project('p1', pictureScene())])
    await adjusting(cv)
    letGo(await drag(cv, 'Exposure', 50))
    await waitFor(() => pending.length > 0)
    await drag(cv, 'Exposure', -50)
    expect(preview(cv)).not.toBeNull()
    expect(pictureImg(cv)?.closest('.is-previewing')).not.toBeNull()
    // The picture's adjusted image for 50 decodes now.
    pending.shift()?.()
    await pause()
    expect(preview(cv)).not.toBeNull()
    expect(
      cv.el.querySelector('[data-cv-id="a"] .bd-cv-media.is-previewing')
    ).not.toBeNull()
    // It is below the preview, which hides it.
    const media = preview(cv)?.parentElement
    expect([...(media?.children ?? [])].at(-1)).toBe(preview(cv))
  })

  test('only the newest drag is painted after image decode', async () => {
    const log = fakeCanvas()
    const release = hold()
    const { cv } = openPage([project('p1', pictureScene())])
    await adjusting(cv)
    for (const value of [10, 20, 30, 40]) await drag(cv, 'Exposure', value)
    release()
    await pause(70)
    const painted = log.puts.filter((p) =>
      p.canvas.classList.contains('bd-cv-adjust-pv')
    )
    expect(painted).toHaveLength(1)
    // Moved again once the pixels are there: one preview a frame as before.
    await drag(cv, 'Exposure', 50)
    expect(
      log.puts.filter((p) => p.canvas.classList.contains('bd-cv-adjust-pv'))
    ).toHaveLength(2)
  })
})

describe('自动 that comes back late', () => {
  test('a slider moved and let go meanwhile: what was set by hand stays', async () => {
    const release = hold()
    const { cv } = openPage([project('p1', pictureScene())])
    await adjusting(cv)
    panelButton(cv, 'Auto').click()
    const s = slider(cv, 'Exposure')
    s.value = '50'
    s.dispatchEvent(new Event('input', { bubbles: true }))
    letGo(s)
    release()
    await pause(20)
    expect(it1()?.adjustments).toEqual({ exposure: 50 })
    expect(slider(cv, 'Exposure').value).toBe('50')
  })

  test('another project opened meanwhile: the panel closed at once, nothing written to that project', async () => {
    const release = hold()
    clearCanvasHistory()
    const p1 = project('p1', pictureScene())
    const p2 = project('p2', pictureScene())
    useBearDrawStore.setState({ uid: null, loaded: false, projects: [] })
    useBearDrawStore.getState().init(1, [p1, p2])
    const root = document.createElement('div')
    document.body.append(root)
    let resize = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          resize = cb
        }
        observe() {}
        disconnect() {}
      }
    )
    let active = p1
    const view = connectCanvas(root, {
      props: () => ({
        project: findProject(active.id) ?? active,
        onEdit: vi.fn(),
        onMarked: vi.fn(),
        onUpload: vi.fn(),
        onExport: vi.fn(),
      }),
      t: () => ((k: string) => k) as unknown as TFunction,
      pickFiles: vi.fn(),
    })
    try {
      Object.defineProperty(view.cv.el, 'clientWidth', { value: 1000 })
      Object.defineProperty(view.cv.el, 'clientHeight', { value: 600 })
      resize()
      await adjusting(view.cv)
      panelButton(view.cv, 'Auto').click()
      active = p2
      view.show(p2)
      expect(panel(view.cv)).toBeNull()
      release()
      await pause(20)
      expect(it1('p2')?.adjustments).toBeUndefined()
      expect(it1('p1')?.adjustments).toBeUndefined()
    } finally {
      view.destroy()
      root.remove()
    }
  })
})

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

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { image } from '../lib/canvas-model'
import { sliderFill } from '../lib/canvas/adjust-panel'
import type { CanvasApi } from '../lib/canvas/types'
import { adjustedPart, drawLook } from '../lib/picture-raster'
import { setLocked } from '../lib/scene/ops'
import type { ImageItem, Scene } from '../types'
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
  press,
  showing,
} from './canvas-picture-bar.fixture'
import { type CanvasLog, fakeCanvas } from './canvas-pixels.fixture'

/*
 * 调色 (T-20 … T-28): a panel at the canvas's top right with 17 sliders in
 * four groups. Dragging one shows on the picture at once (at most once a
 * frame); letting go saves the settings on the picture, one step of 撤销.
 * The canvas then shows the picture's part with the settings, worked out
 * once and kept while it shows. The replica's browser test
 * canvas-crop-browser.mjs drives the same steps.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
  canvasBlob: async () => new Blob(['png'], { type: 'image/png' }),
}))
// The pixels are image-adjust.test.ts's; here the picture's part is a
// canvas of one grey (canvas-pixels.fixture.ts).
vi.mock('../lib/picture-raster', () => ({
  ON_CANVAS: { side: 1200, pixels: 850_000 },
  drawLook: vi.fn(async () => {
    const c = document.createElement('canvas')
    c.width = 400
    c.height = 200
    return c
  }),
  adjustedPart: vi.fn(async () => {
    const c = document.createElement('canvas')
    c.width = 400
    c.height = 200
    return c
  }),
}))

let log: CanvasLog
let made = 0
const revoked: string[] = []

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  log = fakeCanvas()
  made = 0
  revoked.length = 0
  URL.createObjectURL = vi.fn(() => `blob:adjusted-${++made}`)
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
const fileOf = () => `f${++files}`

function pictureScene(over: Partial<ImageItem> = {}, file = fileOf()): Scene {
  return scene([
    picture('a', {
      x: 100,
      y: 100,
      w: 400,
      h: 200,
      natural: { w: 400, h: 200 },
      img: { id: file, w: 400, h: 200 },
      ...over,
    }),
  ])
}

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

const it = () => image(findProject('p1')?.scene ?? pictureScene(), 'a')
const panel = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('aside[aria-label="Adjust colors"]')
const sliders = (cv: CanvasApi) => [
  ...(panel(cv)?.querySelectorAll<HTMLInputElement>('input[type="range"]') ??
    []),
]
const slider = (cv: CanvasApi, name: string) => {
  const s = sliders(cv).find((x) => x.getAttribute('aria-label') === name)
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
const pictureImg = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLImageElement>('[data-cv-id="a"] .bd-cv-img')
const preview = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLCanvasElement>('[data-cv-id="a"] .bd-cv-adjust-pv')

/** The page with the picture selected and 调色 open. */
async function adjusting(s: Scene = pictureScene()) {
  const { cv } = openPage([project('p1', s)])
  await showing(cv, ['a'])
  pickTool(cv, 'Adjust colors')
  await waitFor(() => !!panel(cv))
  // The picture's part is read for the preview.
  await waitFor(() => vi.mocked(drawLook).mock.calls.length > 0)
  await new Promise((r) => setTimeout(r, 0))
  return cv
}

/** Moves a slider as a drag does: input events, no change yet. */
function slide(s: HTMLInputElement, value: number) {
  s.value = String(value)
  s.dispatchEvent(new Event('input', { bubbles: true }))
}
function letGo(s: HTMLInputElement) {
  s.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('the panel (T-20 … T-24)', () => {
  test('调色 with 自动 and 关闭 (重置 hidden while nothing is set), four tabs, 17 sliders in their ranges', async () => {
    const cv = await adjusting()
    const p = panel(cv)
    expect(p?.querySelector('strong')?.textContent).toBe('Adjust colors')
    expect(panelButton(cv, 'Reset').hidden).toBe(true)
    expect(panelButton(cv, 'Auto').getAttribute('aria-pressed')).toBe('false')
    expect(panelButton(cv, 'Close')).toBeTruthy()
    const tabs = [...(p?.querySelectorAll('.bd-cv-adjust-tab') ?? [])]
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Lighting',
      'Color',
      'Fine detail',
      'Effects',
    ])
    const groups = [...(p?.querySelectorAll('section') ?? [])].map((s) => [
      s.getAttribute('aria-label'),
      [...s.querySelectorAll('input')].map(
        (i) => `${i.getAttribute('aria-label')} ${i.min}…${i.max}`
      ),
    ])
    expect(groups).toEqual([
      [
        'Lighting',
        [
          'Brightness -100…100',
          'Exposure -100…100',
          'Contrast -100…100',
          'Highlights -100…100',
          'Shadows -100…100',
          'Whites -100…100',
          'Blacks -100…100',
        ],
      ],
      [
        'Color',
        [
          'Vibrance -100…100',
          'Saturation -100…100',
          'Color temperature -100…100',
          'Tint -100…100',
        ],
      ],
      ['Fine detail', ['Sharpen 0…100', 'Clarity 0…100', 'Grain 0…100']],
      ['Effects', ['Vignette -100…100', 'Soft light 0…100', 'Glow 0…100']],
    ])
    expect(sliders(cv).every((s) => s.value === '0')).toBe(true)
    // The tool shows its panel is open.
    expect(control(cv, 'Adjust colors').getAttribute('aria-pressed')).toBe(
      'true'
    )
  })

  test('a tab scrolls to its group; scrolling lights the group shown', async () => {
    const cv = await adjusting()
    const p = panel(cv)
    const body = p?.querySelector<HTMLElement>('.bd-cv-adjust-scroll')
    const sections = [...(p?.querySelectorAll<HTMLElement>('section') ?? [])]
    sections.forEach((s, i) =>
      Object.defineProperty(s, 'offsetTop', { value: i * 300 })
    )
    const tabs = [
      ...(p?.querySelectorAll<HTMLElement>('.bd-cv-adjust-tab') ?? []),
    ]
    const lit = () =>
      tabs.findIndex((t) => t.getAttribute('aria-pressed') === 'true')
    expect(lit()).toBe(0)
    tabs[2].click()
    expect(body?.scrollTo).toHaveBeenCalledWith({
      top: 600,
      behavior: 'smooth',
    })
    expect(lit()).toBe(2)
    if (!body) throw new Error('no list')
    Object.defineProperty(body, 'clientHeight', { value: 300 })
    Object.defineProperty(body, 'scrollHeight', { value: 1500 })
    body.scrollTop = 320
    body.dispatchEvent(new Event('scroll'))
    expect(lit()).toBe(1)
    // At the end of the list the last group is lit.
    body.scrollTop = 1200
    body.dispatchEvent(new Event('scroll'))
    expect(lit()).toBe(3)
  })

  test('Esc closes it, and so do 关闭 and another selection; nothing is saved', async () => {
    const cv = await adjusting()
    slide(slider(cv, 'Exposure'), 40)
    press('Escape')
    await nextFrame()
    expect(panel(cv)).toBeNull()
    expect(preview(cv)).toBeNull()
    expect(it()?.adjustments).toBeUndefined()
    pickTool(cv, 'Adjust colors')
    await waitFor(() => !!panel(cv))
    panelButton(cv, 'Close').click()
    await nextFrame()
    expect(panel(cv)).toBeNull()
  })

  test('a locked picture can not be adjusted', async () => {
    const s = setLocked(pictureScene(), ['a'], true)
    const { cv } = openPage([project('p1', s)])
    await showing(cv, ['a'])
    expect(control(cv, 'Adjust colors').disabled).toBe(true)
  })
})

describe('a slider’s blue part', () => {
  test('from 0 to the value: none at 0, from the middle on a -100 … 100 slider, from the left on a 0 … 100 one', () => {
    expect(sliderFill(-100, 100, 0)).toEqual({ from: 0.5, to: 0.5 })
    expect(sliderFill(-100, 100, 40)).toEqual({ from: 0.5, to: 0.7 })
    expect(sliderFill(-100, 100, -40)).toEqual({ from: 0.3, to: 0.5 })
    expect(sliderFill(-100, 100, 100)).toEqual({ from: 0.5, to: 1 })
    expect(sliderFill(-100, 100, -100)).toEqual({ from: 0, to: 0.5 })
    expect(sliderFill(0, 100, 0)).toEqual({ from: 0, to: 0 })
    expect(sliderFill(0, 100, 40)).toEqual({ from: 0, to: 0.4 })
    // Out of range reads as the end it passed.
    expect(sliderFill(-100, 100, 250)).toEqual({ from: 0.5, to: 1 })
  })

  test('each slider shows its part, and follows the value as it moves', async () => {
    const cv = await adjusting()
    const fill = (name: string) => {
      const st = slider(cv, name).style
      return [
        st.getPropertyValue('--bd-fill-from'),
        st.getPropertyValue('--bd-fill-to'),
      ]
    }
    const middle = 'calc(8px + (100% - 16px) * 0.5)'
    // At 0 nothing is blue: the part starts and ends in the middle.
    expect(fill('Exposure')).toEqual([middle, middle])
    expect(fill('Sharpen')).toEqual(['0%', '0%'])
    slide(slider(cv, 'Exposure'), 40)
    expect(fill('Exposure')).toEqual([
      middle,
      'calc(8px + (100% - 16px) * 0.7)',
    ])
    slide(slider(cv, 'Exposure'), -100)
    expect(fill('Exposure')).toEqual(['0%', middle])
    slide(slider(cv, 'Sharpen'), 40)
    expect(fill('Sharpen')).toEqual(['0%', 'calc(8px + (100% - 16px) * 0.4)'])
  })
})

describe('preview and saving (T-25)', () => {
  test('a slider dragged shows on the picture at most once a frame; nothing is saved until it is let go', async () => {
    const cv = await adjusting()
    const before = findProject('p1')?.scene
    const s = slider(cv, 'Saturation')
    for (const v of [-20, -40, -60, -80, -100]) slide(s, v)
    expect(log.puts).toHaveLength(0)
    await nextFrame()
    await new Promise((r) => setTimeout(r, 0))
    const shows = log.puts.filter((p) => p.canvas === preview(cv))
    expect(shows).toHaveLength(1)
    // Saturation -100 of a grey is the same grey: the preview shows it.
    expect(shows[0].data.slice(0, 4)).toEqual(
      new Uint8ClampedArray([128, 128, 128, 255])
    )
    expect(pictureImg(cv)?.closest('.is-previewing')).not.toBeNull()
    expect(findProject('p1')?.scene).toBe(before)
    letGo(s)
    expect(it()?.adjustments).toEqual({ saturation: -100 })
    expect(panelButton(cv, 'Reset').hidden).toBe(false)
  })

  test('let go: one step of 撤销; ⌘Z takes it back and the panel follows, ⌘⇧Z brings it again', async () => {
    const cv = await adjusting()
    const s = slider(cv, 'Exposure')
    slide(s, 35)
    letGo(s)
    slide(slider(cv, 'Contrast'), -10)
    letGo(slider(cv, 'Contrast'))
    expect(it()?.adjustments).toEqual({ exposure: 35, contrast: -10 })
    undo()
    expect(it()?.adjustments).toEqual({ exposure: 35 })
    await nextFrame()
    expect(slider(cv, 'Contrast').value).toBe('0')
    expect(slider(cv, 'Exposure').value).toBe('35')
    undo()
    expect(it()?.adjustments).toBeUndefined()
    await nextFrame()
    expect(sliders(cv).every((x) => x.value === '0')).toBe(true)
    expect(panelButton(cv, 'Reset').hidden).toBe(true)
    redo()
    expect(it()?.adjustments).toEqual({ exposure: 35 })
    await nextFrame()
    expect(slider(cv, 'Exposure').value).toBe('35')
  })

  test('the same settings again save nothing', async () => {
    const cv = await adjusting(pictureScene({ adjustments: { glow: 20 } }))
    const before = findProject('p1')?.scene
    letGo(slider(cv, 'Glow'))
    expect(findProject('p1')?.scene).toBe(before)
  })

  test('重置 puts every slider at 0 and saves no settings; 自动 from a small copy, again to undo it (T-26, T-27)', async () => {
    const cv = await adjusting(
      pictureScene({ adjustments: { light: 30, grain: 5 } })
    )
    expect(panelButton(cv, 'Reset').hidden).toBe(false)
    panelButton(cv, 'Reset').click()
    expect(it()?.adjustments).toBeUndefined()
    expect(sliders(cv).every((x) => x.value === '0')).toBe(true)
    expect(panelButton(cv, 'Reset').hidden).toBe(true)
    panelButton(cv, 'Auto').click()
    await waitFor(() => !!it()?.adjustments)
    // A picture of one mid grey: deepest blacks, brightest whites, some
    // vibrance (the replica's formula, image-adjust.test.ts).
    expect(it()?.adjustments).toEqual({ blacks: 60, whites: 45, vibrance: 14 })
    expect(panelButton(cv, 'Auto').getAttribute('aria-pressed')).toBe('true')
    expect(slider(cv, 'Blacks').value).toBe('60')
    // Read from a copy at most 180 px long.
    const sample = log.draws.at(-1)
    expect(Math.max(sample?.w ?? 0, sample?.h ?? 0)).toBe(180)
    panelButton(cv, 'Auto').click()
    expect(it()?.adjustments).toBeUndefined()
    expect(panelButton(cv, 'Auto').getAttribute('aria-pressed')).toBe('false')
  })
})

describe('the adjusted picture on the canvas (T-25, T-28)', () => {
  test('it shows the part worked out with the settings; panning and zooming do not work it out again', async () => {
    const { cv } = openPage([
      project('p1', pictureScene({ adjustments: { saturation: -100 } })),
    ])
    await waitFor(() => pictureImg(cv)?.src === 'blob:adjusted-1')
    expect(vi.mocked(adjustedPart)).toHaveBeenCalledTimes(1)
    const [, crop, settings] = vi.mocked(adjustedPart).mock.calls[0]
    expect(crop).toEqual({ x: 0, y: 0, w: 1, h: 1 })
    expect(settings).toEqual({ saturation: -100 })
    cv.setCamera({ x: 300, y: -50, s: 3 })
    cv.setCamera({ x: 10, y: 10, s: 0.4 })
    await new Promise((r) => setTimeout(r, 400))
    expect(vi.mocked(adjustedPart)).toHaveBeenCalledTimes(1)
    expect(pictureImg(cv)?.src).toBe('blob:adjusted-1')
  })

  test('two pictures of one file with the same settings: worked out once', async () => {
    const file = fileOf()
    const s = scene([
      picture('a', {
        img: { id: file, w: 400, h: 200 },
        natural: { w: 400, h: 200 },
        adjustments: { tint: 12 },
      }),
      picture('b', {
        x: 600,
        img: { id: file, w: 400, h: 200 },
        natural: { w: 400, h: 200 },
        adjustments: { tint: 12 },
      }),
    ])
    const { cv } = openPage([project('p1', s)])
    const imgOf = (id: string) =>
      cv.el.querySelector<HTMLImageElement>(`[data-cv-id="${id}"] .bd-cv-img`)
    await waitFor(
      () =>
        imgOf('a')?.src === 'blob:adjusted-1' &&
        imgOf('b')?.src === 'blob:adjusted-1'
    )
    expect(vi.mocked(adjustedPart)).toHaveBeenCalledTimes(1)
  })

  test('a picture without 调色 shows its file as before and loads none of it', async () => {
    const { cv } = openPage([project('p1', pictureScene())])
    await waitFor(() => !!pictureImg(cv))
    await new Promise((r) => setTimeout(r, 50))
    expect(pictureImg(cv)?.src).toMatch(/^blob:f\d+-(thumb|full)$/)
    expect(vi.mocked(adjustedPart)).not.toHaveBeenCalled()
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  test('saved, the picture shows the new settings from the preview’s pixels; reset, its file again', async () => {
    const cv = await adjusting()
    const s = slider(cv, 'Vignette')
    slide(s, 50)
    await nextFrame()
    await new Promise((r) => setTimeout(r, 0))
    letGo(s)
    await waitFor(() => pictureImg(cv)?.src === 'blob:adjusted-1')
    // The preview already drew them: nothing worked out again.
    expect(vi.mocked(adjustedPart)).not.toHaveBeenCalled()
    panelButton(cv, 'Reset').click()
    await waitFor(() => !!pictureImg(cv)?.src.match(/^blob:f\d+-/))
  })

  test('deleted, or given another file, the picture lets its pixels go', async () => {
    const { cv } = openPage([
      project('p1', pictureScene({ adjustments: { clarity: 40 } })),
    ])
    await waitFor(() => pictureImg(cv)?.src === 'blob:adjusted-1')
    const store = useBearDrawStore.getState()
    store.updateProject('p1', (p) => ({
      ...p,
      scene: {
        ...p.scene,
        items: p.scene.items.map((x) =>
          x.kind === 'image'
            ? { ...x, img: { id: fileOf(), w: 400, h: 200 } }
            : x
        ),
      },
    }))
    await waitFor(() => revoked.includes('blob:adjusted-1'))
    await waitFor(() => pictureImg(cv)?.src === 'blob:adjusted-2')
    store.updateProject('p1', (p) => ({
      ...p,
      scene: { ...p.scene, items: [] },
    }))
    await waitFor(() => revoked.includes('blob:adjusted-2'))
  })

  test('opened again (a reload), the picture shows its settings', async () => {
    const s = pictureScene({ adjustments: { exposure: -30 } })
    const first = openPage([project('p1', s)])
    await waitFor(() => pictureImg(first.cv)?.src === 'blob:adjusted-1')
    closePages()
    const again = openPage([project('p1', s)])
    await waitFor(() => !!pictureImg(again.cv)?.src.startsWith('blob:adjusted'))
    expect(image(findProject('p1')?.scene ?? s, 'a')?.adjustments).toEqual({
      exposure: -30,
    })
  })
})

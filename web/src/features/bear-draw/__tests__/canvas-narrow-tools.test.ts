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

import { image } from '../lib/canvas-model'
import type { CanvasApi } from '../lib/canvas/types'
import type { ImageItem } from '../types'
import {
  cleanUp,
  elOf,
  picture,
  pointer,
  scene,
  showScene,
} from './canvas-fixture'
import {
  barWidth,
  control,
  controls,
  layOutBar,
  menuItems,
  MORE_TOOLS,
  nextFrame,
  press,
  settle,
} from './canvas-picture-bar.fixture'
import { fakeCanvas } from './canvas-pixels.fixture'

/*
 * Narrow cards (phones, a narrow window): the canvas is looked at and
 * zoomed, and a finished picture keeps its own tools (用户的决定第 10 条):
 * a tap selects it and its bar has 快捷编辑, 裁剪, 调色, 旋转翻转 and
 * 转矢量图 by finger, 更多 with the tools that fill the chat's box and
 * 改文字, then
 * 更多操作, 下载 and 接着改. The editor stays on
 * wide cards: no moving, resizing, turning by handle, making or deleting,
 * no choice of tools. Read-only for another reason (a failed save) still
 * changes nothing.
 */

vi.mock('../lib/picture-raster', () => ({
  ON_CANVAS: { side: 1200, pixels: 850_000 },
  TO_TRACE: { side: 768, pixels: 380_000 },
  drawLook: vi.fn(async () => {
    const c = document.createElement('canvas')
    c.width = 80
    c.height = 40
    return c
  }),
  adjustedPart: vi.fn(async () => document.createElement('canvas')),
}))

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  localStorage.clear()
  fakeCanvas()
  URL.createObjectURL = vi.fn(() => 'blob:made')
  URL.revokeObjectURL = vi.fn()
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

/** A 800 × 400 picture at 200, 100 at half size: on screen 100, 50, 400 × 200. */
function phone(
  opts: Parameters<typeof showScene>[1] = {},
  over: Partial<ImageItem> = {}
) {
  const v = showScene(
    scene([
      picture('a', {
        x: 200,
        y: 100,
        w: 800,
        h: 400,
        natural: { w: 800, h: 400 },
        ...over,
      }),
    ]),
    {
      camera: { x: 0, y: 0, s: 0.5 },
      size: [390, 700],
      readOnly: 'pictures',
      quickEdit: async () => ({ status: 'cancelled' }),
      readText: async () => ({ status: 'cancelled' }),
      editText: async () => ({ status: 'cancelled' }),
      ...opts,
    }
  )
  const it = () => image(v.scene(), 'a') as ImageItem
  return { ...v, it }
}

/** A finger taps the picture at screen 300, 150. */
async function tap(cv: CanvasApi) {
  const el = elOf(cv, 'a')
  if (!el) throw new Error('no picture')
  const touch = { pointerType: 'touch' }
  pointer(el, 'pointerdown', 300, 150, touch)
  pointer(cv.el, 'pointerup', 300, 150, touch)
  await settle()
  await nextFrame()
}

const NARROW_BAR = [
  'Quick edit',
  'Crop',
  'Adjust colors',
  'Flip and rotate',
  'Vectorize',
  MORE_TOOLS,
  'More object actions',
  'Download',
  'Keep editing',
]

/**
 * What 更多 holds there: the tools that fill the chat's box (M-01 …
 * M-07), and 改文字 (M-10); 拆分图层 is not there.
 */
const PROMPT_TOOL_NAMES = [
  'Make sharper',
  'Remove background',
  'Expand and change ratio',
  'Smart erase',
  'Multiple angles',
  'Change text in picture',
  'Move an element',
  'Real-object mockup',
]

describe('a picture’s tools on narrow cards', () => {
  test('a tap selects the picture; its bar has 快捷编辑, the four tools, 更多, then 更多操作, 下载, 接着改', async () => {
    const v = phone()
    await tap(v.cv)
    expect(v.cv.getSelection()).toEqual(['a'])
    expect(controls(v.cv)).toEqual(NARROW_BAR)
    // 更多 holds the tools that fill the chat's box and 改文字; no tool to
    // choose.
    control(v.cv, MORE_TOOLS).click()
    expect(menuItems(v.cv)).toEqual(PROMPT_TOOL_NAMES)
  })

  test('裁剪 by finger: the lower-right handle dragged to the middle, then 应用 (iphone_canvas_crop.py)', async () => {
    // Wide enough for the whole picture and its handles: 裁剪 leaves the view.
    const v = phone({ size: [560, 700] })
    await tap(v.cv)
    control(v.cv, 'Crop').click()
    await waitFor(() => !!v.cv.el.querySelector('.bd-cv-crop-form'))
    await nextFrame()
    const se = v.cv.el.querySelector<HTMLElement>('[data-corner="se"]')
    const overlay = v.cv.el.querySelector<HTMLElement>('.bd-cv-crop')
    if (!se || !overlay) throw new Error('no crop box')
    const touch = { pointerType: 'touch' }
    // From the corner (500, 250 on screen) to 47 % of the width.
    pointer(se, 'pointerdown', 500, 250, touch)
    pointer(overlay, 'pointermove', 400, 248, touch)
    pointer(overlay, 'pointermove', 288, 248, touch)
    pointer(overlay, 'pointerup', 288, 248, touch)
    expect(v.edits).toHaveLength(0)
    control(v.cv, 'Apply').click()
    expect(v.edits).toHaveLength(1)
    const crop = v.it().crop
    expect(crop?.w).toBeCloseTo(0.47, 2)
    expect(crop?.h).toBeGreaterThan(0.83)
    // The picture did not move or get bigger by the finger.
    expect(v.it()).toMatchObject({ x: 200, y: 100 })
  })

  test('a canvas too narrow for the four tools: the last ones go into 更多; the actions stay', async () => {
    const undo = layOutBar()
    try {
      const v = phone({ size: [260, 700] })
      await tap(v.cv)
      const shown = controls(v.cv)
      expect(shown).toEqual([
        'Quick edit',
        'Crop',
        'Adjust colors',
        ...NARROW_BAR.slice(5),
      ])
      expect(barWidth(v.cv)).toBeLessThanOrEqual(260 - 16)
      control(v.cv, MORE_TOOLS).click()
      expect(menuItems(v.cv)).toEqual([
        'Flip and rotate',
        'Vectorize',
        ...PROMPT_TOOL_NAMES,
      ])
      // A tool from there works as from the bar.
      ;[...v.cv.el.querySelectorAll<HTMLButtonElement>('.bd-cv-menu-item')]
        .find((b) => b.textContent === 'Flip and rotate')
        ?.click()
      await nextFrame()
      control(v.cv, 'Rotate 90°').click()
      expect(v.it().rotation).toBe(90)
    } finally {
      undo()
    }
  })

  test('second touch cannot resize the first finger crop', async () => {
    const v = phone()
    await tap(v.cv)
    control(v.cv, 'Crop').click()
    await waitFor(() => !!v.cv.el.querySelector('.bd-cv-crop-form'))
    const overlay = v.cv.el.querySelector<HTMLElement>('.bd-cv-crop')
    const se = overlay?.querySelector<HTMLElement>('[data-corner="se"]')
    if (!overlay || !se) throw new Error('no crop box')
    const width = control<HTMLInputElement>(v.cv, 'Crop width')
    const first = { pointerType: 'touch', pointerId: 1 }
    const second = { pointerType: 'touch', pointerId: 2 }
    pointer(se, 'pointerdown', 500, 250, first)
    pointer(overlay, 'pointermove', 400, 240, first)
    const dragged = width.value
    pointer(overlay, 'pointerdown', 160, 110, second)
    pointer(overlay, 'pointermove', 170, 115, second)
    expect(width.value).toBe(dragged)
    // The second finger lifting does not end the first one's drag.
    pointer(overlay, 'pointerup', 170, 115, second)
    pointer(overlay, 'pointermove', 300, 240, first)
    expect(width.value).not.toBe(dragged)
    pointer(overlay, 'pointerup', 300, 240, first)
  })

  test('narrow picture edit can be undone', async () => {
    const onAction = vi.fn()
    const v = phone({ onAction })
    await tap(v.cv)
    control(v.cv, 'Flip and rotate').click()
    await nextFrame()
    control(v.cv, 'Rotate 90°').click()
    v.cv.setSteps({ undo: true, redo: false })
    const undoBtn = v.cv.el.querySelector<HTMLButtonElement>('[data-ui="undo"]')
    const redoBtn = v.cv.el.querySelector<HTMLButtonElement>('[data-ui="redo"]')
    expect(undoBtn?.hidden).toBe(false)
    expect(undoBtn?.disabled).toBe(false)
    expect(redoBtn?.hidden).toBe(false)
    expect(redoBtn?.disabled).toBe(true)
    undoBtn?.click()
    v.cv.el.focus()
    press('z', { metaKey: true })
    press('z', { metaKey: true, shiftKey: true })
    expect(onAction.mock.calls.map(([id]) => id)).toEqual([
      'undo',
      'undo',
      'redo',
    ])
  })

  test('翻转与旋转 and 调色 save their change; 矢量化 opens its window', async () => {
    const v = phone()
    await tap(v.cv)
    control(v.cv, 'Flip and rotate').click()
    await nextFrame()
    control(v.cv, 'Rotate 90°').click()
    control(v.cv, 'Flip horizontally').click()
    expect(v.it()).toMatchObject({ rotation: 90, flipX: true })
    control(v.cv, 'Back to picture tools').click()
    await nextFrame()
    control(v.cv, 'Adjust colors').click()
    const panel = () =>
      v.cv.el.querySelector<HTMLElement>('aside[aria-label="Adjust colors"]')
    await waitFor(() => !!panel())
    const s = panel()?.querySelector<HTMLInputElement>(
      'input[aria-label="Saturation"]'
    )
    if (!s) throw new Error('no slider')
    s.value = '25'
    s.dispatchEvent(new Event('input', { bubbles: true }))
    s.dispatchEvent(new Event('change', { bubbles: true }))
    expect(v.it().adjustments).toEqual({ saturation: 25 })
    press('Escape')
    await nextFrame()
    expect(panel()).toBeNull()
    vi.stubGlobal(
      'Worker',
      class {
        addEventListener() {}
        postMessage() {}
        terminate() {}
      }
    )
    control(v.cv, 'Vectorize').click()
    await waitFor(
      () => !!v.cv.el.querySelector('[role="dialog"][aria-label="Vectorize"]')
    )
    expect(v.edits).toHaveLength(3)
  })

  test('the editor stays off: no handles, no moving, no deleting, no making', async () => {
    const v = phone()
    await tap(v.cv)
    const handles = [
      ...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-hd, [data-cv-rotate]'),
    ]
    expect(
      handles.every((hd) => hd.style.display === 'none' || hd.hidden)
    ).toBe(true)
    const el = elOf(v.cv, 'a')
    if (!el) throw new Error('no picture')
    pointer(el, 'pointerdown', 300, 150)
    pointer(v.cv.el, 'pointermove', 360, 200)
    pointer(v.cv.el, 'pointermove', 420, 260)
    pointer(v.cv.el, 'pointerup', 420, 260)
    for (const k of ['Delete', 'Backspace', 't', 'r']) press(k)
    await nextFrame()
    expect(v.edits).toHaveLength(0)
    expect(v.it()).toMatchObject({ x: 200, y: 100, w: 800, h: 400 })
    expect(v.scene().items).toHaveLength(1)
  })

  test('a locked picture: the tools are off', async () => {
    const v = phone({}, { locked: true })
    await tap(v.cv)
    const off = controls(v.cv).filter((x) => x.endsWith('(off)'))
    expect(off).toEqual(NARROW_BAR.slice(0, 5).map((x) => `${x} (off)`))
  })
})

describe('only looking (a failed save): nothing changes', () => {
  test('no picture tools on its bar, and none of them can be reached', async () => {
    const v = phone({ readOnly: true })
    await tap(v.cv)
    expect(v.cv.getSelection()).toEqual(['a'])
    expect(v.cv.el.querySelector('.bd-cv-tb [data-pic]')).toBeNull()
    for (const name of NARROW_BAR.slice(0, 6)) {
      expect(controls(v.cv)).not.toContain(name)
    }
    expect(v.edits).toHaveLength(0)
  })

  test('no 撤销 or 重做 either, by button or key', async () => {
    const onAction = vi.fn()
    const v = phone({ readOnly: true, onAction })
    v.cv.setSteps({ undo: true, redo: true })
    for (const k of ['undo', 'redo']) {
      const b = v.cv.el.querySelector<HTMLButtonElement>(`[data-ui="${k}"]`)
      expect(b?.hidden).toBe(true)
      expect(b?.disabled).toBe(true)
    }
    v.cv.el.focus()
    press('z', { metaKey: true })
    press('z', { metaKey: true, shiftKey: true })
    expect(onAction).not.toHaveBeenCalled()
  })

  test('narrow, then only looking: an open tool closes and saves nothing', async () => {
    const v = phone()
    await tap(v.cv)
    control(v.cv, 'Flip and rotate').click()
    await nextFrame()
    v.cv.setReadOnly(true)
    await nextFrame()
    expect(controls(v.cv)).not.toContain('Rotate 90°')
    expect(v.cv.el.querySelector('.bd-cv-tb [data-pic]')).toBeNull()
    expect(v.edits).toHaveLength(0)
  })
})

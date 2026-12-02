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

import { STORAGE_KEYS } from '../constants'
import {
  DEFAULT_PREFS,
  IMAGE_TOOLS,
  readToolPrefs,
  toolPrefs,
} from '../lib/canvas/image-tools'
import { movePin } from '../lib/canvas/tool-customizer'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import {
  control,
  controls,
  focused,
  MORE_TOOLS,
  nextFrame,
  pickTool,
  press,
  showing,
} from './canvas-picture-bar.fixture'

/*
 * Which tools sit on the picture toolbar (T-04 … T-07): the 自定义工具栏
 * dialog and the settings it keeps in this browser for every project.
 * Ported from the replica's image-toolbar.test.mjs and the toolbar part
 * of canvas-crop-browser.mjs.
 */

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('the settings (image-toolbar.test.mjs)', () => {
  test('13 tools in the original site’s order without GIF动图; the three that work pinned, names shown', () => {
    expect(IMAGE_TOOLS).toEqual([
      'upscale',
      'removeBg',
      'splitLayers',
      'expand',
      'erase',
      'crop',
      'adjust',
      'angles',
      'vectorize',
      'editText',
      'transform',
      'moveObject',
      'mockup',
    ])
    expect(toolPrefs(null)).toEqual({
      pins: ['crop', 'adjust', 'transform'],
      names: true,
    })
  })

  test('pins keep the user’s order, without repeats and tools this build does not know; none is fine', () => {
    const raw = {
      pins: ['vectorize', 'gif', 'crop', 'vectorize'],
      names: false,
    }
    const prefs = toolPrefs(raw)
    expect(prefs).toEqual({ pins: ['vectorize', 'crop'], names: false })
    prefs.pins.pop()
    expect(raw.pins).toHaveLength(4)
    expect(toolPrefs({ pins: [], names: false })).toEqual({
      pins: [],
      names: false,
    })
    expect(toolPrefs({ pins: 42, names: 'false' })).toEqual(DEFAULT_PREFS)
  })

  test('kept in this browser under the page’s key; damaged text reads as the defaults', () => {
    localStorage.setItem(
      STORAGE_KEYS.imageTools,
      JSON.stringify({ pins: ['crop'], names: false })
    )
    expect(readToolPrefs()).toEqual({ pins: ['crop'], names: false })
    // Kept as saved under the old defaults, which are all coming soon.
    const old = { pins: ['upscale', 'removeBg', 'splitLayers'], names: true }
    localStorage.setItem(STORAGE_KEYS.imageTools, JSON.stringify(old))
    expect(readToolPrefs()).toEqual(old)
    localStorage.setItem(STORAGE_KEYS.imageTools, '{oops')
    expect(readToolPrefs()).toEqual(DEFAULT_PREFS)
  })

  test('a pin moves to another place; past the ends it stays', () => {
    const pins = ['upscale', 'removeBg', 'crop'] as const
    expect(movePin(pins, 'crop', 0)).toEqual(['crop', 'upscale', 'removeBg'])
    expect(movePin(pins, 'upscale', 3)).toEqual([...pins])
    expect(movePin(pins, 'upscale', -1)).toEqual([...pins])
  })
})

/** The picture selected, its 更多 open, 自定义工具栏 chosen. */
async function customizing() {
  const v = showScene(scene([picture('a', { x: 200, y: 100 })]), {
    camera: { x: 0, y: 0, s: 0.5 },
  })
  await showing(v.cv, ['a'])
  await open(v.cv)
  return v
}

async function open(cv: ReturnType<typeof showScene>['cv']) {
  pickTool(cv, 'Customize toolbar')
  for (let i = 0; i < 100 && !dialog(cv); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
}

const dialog = (cv: ReturnType<typeof showScene>['cv']) =>
  cv.el.querySelector<HTMLElement>('[role="dialog"]')

function inDialog(cv: ReturnType<typeof showScene>['cv'], name: string) {
  const d = dialog(cv)
  const b = [...(d?.querySelectorAll<HTMLElement>('button, input') ?? [])].find(
    (x) =>
      (x.getAttribute('aria-label') ?? x.textContent?.trim()) === name ||
      x.closest('label')?.textContent === name
  )
  if (!b) throw new Error(`no ${name}`)
  return b
}

/** The tools in the preview bar, in order. */
const preview = (cv: ReturnType<typeof showScene>['cv']) =>
  [...(dialog(cv)?.querySelectorAll<HTMLElement>('[data-pin]') ?? [])].map(
    (p) => p.dataset.pin
  )

const tiles = (cv: ReturnType<typeof showScene>['cv']) => [
  ...(dialog(cv)?.querySelectorAll<HTMLElement>('[data-choice]') ?? []),
]

/** The grid's tools: name, whether it works yet, and whether it is pinned. */
const grid = (cv: ReturnType<typeof showScene>['cv']) =>
  tiles(cv).map((b) => {
    const soon = b.querySelector('.bd-cv-dlg-soon')?.textContent
    const on = b.getAttribute('aria-pressed') === 'true'
    return `${b.querySelector('span')?.textContent}${soon ? ` · ${soon}` : ''}${on ? ' ✓' : ''}`
  })

/** A tool in the grid by its name. */
function tile(cv: ReturnType<typeof showScene>['cv'], name: string) {
  const b = tiles(cv).find((x) => x.querySelector('span')?.textContent === name)
  if (!b) throw new Error(`no tool ${name} in the grid`)
  return b
}

describe('自定义工具栏', () => {
  test('a modal dialog: title, the note, the grid of 13 with the pinned ones on, the preview', async () => {
    const v = await customizing()
    const d = dialog(v.cv)
    expect(d?.getAttribute('aria-modal')).toBe('true')
    expect(d?.querySelector('h2')?.textContent).toBe('Customize toolbar')
    expect(d?.querySelector('p')?.textContent).toBe(
      'Choose the tools to pin to the toolbar. Drag them in the preview below to reorder.'
    )
    // Those that do nothing yet say so, and can still be pinned.
    expect(grid(v.cv)).toEqual([
      'Make sharper · Coming soon',
      'Remove background · Coming soon',
      'Split into layers · Coming soon',
      'Expand and change ratio · Coming soon',
      'Smart erase · Coming soon',
      'Crop ✓',
      'Adjust colors ✓',
      'Multiple angles · Coming soon',
      'Vectorize',
      'Change text in picture · Coming soon',
      'Flip and rotate ✓',
      'Move an element · Coming soon',
      'Real-object mockup · Coming soon',
    ])
    expect(preview(v.cv)).toEqual(['crop', 'adjust', 'transform'])
    tile(v.cv, 'Smart erase').click()
    expect(grid(v.cv)[4]).toBe('Smart erase · Coming soon ✓')
    expect(preview(v.cv)).toEqual(['crop', 'adjust', 'transform', 'erase'])
    // 快捷编辑 leads the preview, without a Tab sign (T-08 is not wired up).
    expect(d?.querySelector('.bd-cv-dlg-preview')?.textContent).toContain(
      'Quick edit'
    )
    expect(d?.textContent).not.toContain('Tab')
    expect(d?.contains(focused())).toBe(true)
  })

  test('取消 keeps the toolbar as it was', async () => {
    const v = await customizing()
    tile(v.cv, 'Vectorize').click()
    expect(preview(v.cv)).toContain('vectorize')
    inDialog(v.cv, 'Cancel').click()
    await nextFrame()
    expect(dialog(v.cv)).toBeNull()
    expect(controls(v.cv)).not.toContain('Vectorize')
    expect(localStorage.getItem(STORAGE_KEYS.imageTools)).toBeNull()
    // The focus is back on 更多.
    expect(focused()).toBe(control(v.cv, MORE_TOOLS))
  })

  test('pin, order with the arrow keys, names off, 保存: the bar, also after a reload', async () => {
    const v = await customizing()
    tile(v.cv, 'Vectorize').click()
    tile(v.cv, 'Make sharper').click()
    expect(preview(v.cv)).toEqual([
      'crop',
      'adjust',
      'transform',
      'vectorize',
      'upscale',
    ])
    const chip = (id: string) =>
      dialog(v.cv)?.querySelector<HTMLElement>(
        `[data-pin="${id}"] .bd-cv-dlg-chip`
      )
    chip('vectorize')?.focus()
    press('ArrowLeft')
    expect(preview(v.cv)).toEqual([
      'crop',
      'adjust',
      'vectorize',
      'transform',
      'upscale',
    ])
    // The focus stays on the tool moved.
    expect(focused()).toBe(chip('vectorize'))
    const names = inDialog(v.cv, 'Show tool names') as HTMLInputElement
    names.click()
    expect(names.checked).toBe(false)
    inDialog(v.cv, 'Save').click()
    await nextFrame()
    expect(controls(v.cv).slice(1, 6)).toEqual([
      'Crop',
      'Adjust colors',
      'Vectorize',
      'Flip and rotate',
      'Make sharper (off)',
    ])
    // Icons only now.
    expect(control(v.cv, 'Vectorize').textContent).toBe('')
    // Every project and every visit: kept in this browser.
    cleanUp()
    const again = showScene(scene([picture('b')]), {
      camera: { x: 0, y: 0, s: 0.5 },
    })
    await showing(again.cv, ['b'])
    expect(controls(again.cv)).toContain('Vectorize')
  })

  test('a tool dragged onto another takes its place', async () => {
    const v = await customizing()
    const chip = (id: string) =>
      dialog(v.cv)?.querySelector<HTMLElement>(
        `[data-pin="${id}"] .bd-cv-dlg-chip`
      )
    const target = chip('crop')
    if (!target) throw new Error('no chip')
    // jsdom has no layout: the element under the pointer is given.
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: () => target,
    })
    const from = chip('transform')
    from?.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        pointerId: 3,
      })
    )
    from?.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        pointerId: 3,
        clientX: 10,
        clientY: 10,
      })
    )
    expect(preview(v.cv)).toEqual(['transform', 'crop', 'adjust'])
    Reflect.deleteProperty(document, 'elementFromPoint')
  })

  test('a second finger neither takes a drag over nor ends it', async () => {
    const v = await customizing()
    const chip = (id: string) =>
      dialog(v.cv)?.querySelector<HTMLElement>(
        `[data-pin="${id}"] .bd-cv-dlg-chip`
      )
    const target = chip('crop')
    if (!target) throw new Error('no chip')
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: () => target,
    })
    const touch = (
      el: HTMLElement | null | undefined,
      type: string,
      id: number
    ) =>
      el?.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          button: 0,
          pointerId: id,
          pointerType: 'touch',
        })
      )
    touch(chip('transform'), 'pointerdown', 3)
    touch(chip('adjust'), 'pointerdown', 4)
    touch(chip('adjust'), 'pointerup', 4)
    expect(preview(v.cv)).toEqual(['crop', 'adjust', 'transform'])
    touch(chip('adjust'), 'pointercancel', 4)
    touch(chip('transform'), 'pointerup', 3)
    expect(preview(v.cv)).toEqual(['transform', 'crop', 'adjust'])
    Reflect.deleteProperty(document, 'elementFromPoint')
  })

  test('移除 unpins; none pinned is fine; 恢复默认 brings the three back', async () => {
    const v = await customizing()
    for (const name of ['Crop', 'Adjust colors', 'Flip and rotate']) {
      inDialog(v.cv, `Remove ${name}`).click()
    }
    expect(preview(v.cv)).toEqual([])
    expect(grid(v.cv).some((t) => t.endsWith('✓'))).toBe(false)
    inDialog(v.cv, 'Save').click()
    await nextFrame()
    expect(controls(v.cv).slice(0, 2)).toEqual(['Quick edit (off)', MORE_TOOLS])
    await open(v.cv)
    inDialog(v.cv, 'Restore defaults').click()
    expect(preview(v.cv)).toEqual(['crop', 'adjust', 'transform'])
  })

  test('Esc is 取消; the focus stays in the dialog; the canvas leaves the keys alone meanwhile', async () => {
    const v = await customizing()
    const d = dialog(v.cv)
    const all = [...(d?.querySelectorAll<HTMLElement>('button, input') ?? [])]
    all.at(-1)?.focus()
    press('Tab')
    expect(focused()).toBe(all[0])
    press('Tab', { shiftKey: true })
    expect(focused()).toBe(all.at(-1))
    // V would pick the select tool; Delete would delete the picture.
    press('Delete')
    expect(v.edits).toHaveLength(0)
    press('Escape')
    expect(dialog(v.cv)).toBeNull()
    expect(v.cv.getSelection()).toEqual(['a'])
  })
})

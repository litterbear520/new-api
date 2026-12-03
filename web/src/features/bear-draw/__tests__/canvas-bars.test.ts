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

import type { CanvasApi } from '../lib/canvas/types'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import { key } from './canvas-page.fixture'
import { showing } from './canvas-picture-bar.fixture'

/*
 * The bars in the replica's places: the tools along the bottom middle
 * (C-52) and, at the bottom left, background, layers, undo, redo, zoom
 * out, the zoom and zoom in (C-57), with the minimap there too and no
 * second zoom bar. ⌘S saves now, ⌘E exports a PNG, C opens the chat
 * (C-49, C-50); M is still 圈选.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

const ui = (cv: CanvasApi, sel: string) =>
  [...cv.el.querySelectorAll<HTMLElement>(`${sel} > button`)].map(
    (b) => b.dataset.ui ?? b.dataset.tool
  )
const button = (cv: CanvasApi, name: string) => {
  const b = cv.el.querySelector<HTMLButtonElement>(
    `[data-ui="${name}"], [data-tool="${name}"]`
  )
  if (!b) throw new Error(`no ${name}`)
  return b
}

describe('the tool bar', () => {
  test('the replica’s order, 圈选 after the hand, 我的素材 after the making tools, the two exports last; names as tips', () => {
    const v = showScene(scene([]))
    expect(ui(v.cv, '.bd-cv-tools')).toEqual([
      'select',
      'hand',
      'mark',
      'generator',
      'upload',
      'frame',
      'rect',
      'ellipse',
      'line',
      'text',
      'assets',
      'export-png',
      'export-more',
    ])
    expect(button(v.cv, 'assets').getAttribute('aria-label')).toBe('My assets')
    expect(button(v.cv, 'assets').title).toBe(
      'My assets · put its pictures on the canvas'
    )
    expect(button(v.cv, 'export-png').getAttribute('aria-label')).toBe(
      'Export PNG'
    )
    expect(button(v.cv, 'export-more').getAttribute('aria-label')).toBe(
      'More export formats'
    )
    expect(button(v.cv, 'ellipse').getAttribute('aria-label')).toBe(
      'Ellipse (O)'
    )
  })

  test('only looking: select, hand, 圈选 and the exports stay; narrow cards keep 导出 PNG only', () => {
    const v = showScene(scene([]), { readOnly: true })
    const left = [
      ...v.cv.el.querySelectorAll<HTMLButtonElement>('.bd-cv-tools > button'),
    ].filter((b) => !b.hidden)
    expect(left.map((b) => b.dataset.ui ?? b.dataset.tool)).toEqual([
      'select',
      'hand',
      'mark',
      'export-png',
      'export-more',
    ])
    v.cv.setReadOnly('pictures')
    expect(button(v.cv, 'export-png').hidden).toBe(false)
    expect(button(v.cv, 'export-more').hidden).toBe(true)
    v.cv.setReadOnly(false)
    expect(button(v.cv, 'export-more').hidden).toBe(false)
  })

  test('a line between the tools and the two exports; 更多导出格式 is not the bars’ ⋯, 导出所选 not 下载', async () => {
    const v = showScene(scene([picture('a')]))
    const png = button(v.cv, 'export-png')
    expect(
      png.previousElementSibling?.classList.contains('bd-cv-bar-sep')
    ).toBe(true)
    expect(png.previousElementSibling?.previousElementSibling).toBe(
      button(v.cv, 'assets')
    )
    await showing(v.cv, ['a'])
    const icon = (act: string) =>
      v.cv.el.querySelector(`.bd-cv-tb [data-act="${act}"] svg`)?.outerHTML
    const more = button(v.cv, 'export-more').querySelector('svg')?.outerHTML
    expect(icon('more')).toBeTruthy()
    expect(more).not.toBe(icon('more'))
    expect(icon('export-selection')).toBeTruthy()
    expect(icon('export-selection')).not.toBe(icon('download'))
    expect(icon('export-selection')).not.toBe(
      png.querySelector('svg')?.outerHTML
    )
  })

  test('the exports are on with nothing to export yet: pressing says why', () => {
    const onAction = vi.fn()
    const v = showScene(scene([]), { onAction })
    expect(button(v.cv, 'export-png').disabled).toBe(false)
    button(v.cv, 'export-png').click()
    expect(onAction).toHaveBeenLastCalledWith('export-png', expect.anything())
    button(v.cv, 'export-more').click()
    expect(onAction).toHaveBeenLastCalledWith('export-more', expect.anything())
  })
})

describe('the bar at the bottom left', () => {
  test('background, layers, undo, redo, zoom out, the zoom, zoom in, then the minimap', () => {
    const v = showScene(scene([]))
    expect(ui(v.cv, '.bd-cv-foot')).toEqual([
      'bg',
      'layers',
      'undo',
      'redo',
      'zoom-out',
      'zoom',
      'zoom-in',
      'mini',
    ])
    // One set of zoom controls.
    expect(v.cv.el.querySelectorAll('[data-ui="zoom"]')).toHaveLength(1)
    expect(v.cv.el.querySelectorAll('[data-ui="mini"]')).toHaveLength(1)
    expect(v.cv.el.querySelector('.bd-cv-zoom')).toBeNull()
  })

  test('undo and redo are off until there is a step to take', () => {
    const onAction = vi.fn()
    const v = showScene(scene([]), { onAction })
    expect(button(v.cv, 'undo').disabled).toBe(true)
    expect(button(v.cv, 'redo').disabled).toBe(true)
    v.cv.setSteps({ undo: true, redo: false })
    expect(button(v.cv, 'undo').disabled).toBe(false)
    expect(button(v.cv, 'redo').disabled).toBe(true)
    button(v.cv, 'undo').click()
    expect(onAction).toHaveBeenCalledWith('undo', expect.anything())
    v.cv.setSteps({ undo: false, redo: true })
    button(v.cv, 'redo').click()
    expect(onAction).toHaveBeenCalledWith('redo', expect.anything())
    // Only looking: they go, and come back as they were.
    v.cv.setReadOnly(true)
    expect(button(v.cv, 'redo').hidden).toBe(true)
    v.cv.setReadOnly(false)
    expect(button(v.cv, 'redo').disabled).toBe(false)
    expect(button(v.cv, 'undo').disabled).toBe(true)
  })

  test('zoom out and in step by the zoom keys; the minimap opens from here', () => {
    const v = showScene(scene([picture('a')]))
    const s0 = v.cv.getCamera().s
    button(v.cv, 'zoom-in').click()
    expect(v.cv.getCamera().s).toBeGreaterThan(s0)
    button(v.cv, 'zoom-out').click()
    button(v.cv, 'zoom-out').click()
    expect(v.cv.getCamera().s).toBeLessThan(s0)
    button(v.cv, 'mini').click()
    expect(v.cv.el.querySelector<HTMLElement>('.bd-cv-mini')?.hidden).toBe(
      false
    )
  })

  test('background and layers ask the page to open its panel above the button', () => {
    const onAction = vi.fn()
    const v = showScene(scene([]), { onAction })
    button(v.cv, 'layers').click()
    expect(onAction).toHaveBeenLastCalledWith(
      'layers',
      expect.objectContaining({ anchor: expect.anything() })
    )
    button(v.cv, 'bg').click()
    expect(onAction).toHaveBeenLastCalledWith(
      'background',
      expect.objectContaining({ anchor: expect.anything() })
    )
  })

  test('only looking: background, layers, undo and redo go; the view stays', () => {
    const v = showScene(scene([]), { readOnly: true })
    const left = [
      ...v.cv.el.querySelectorAll<HTMLButtonElement>('.bd-cv-foot > button'),
    ].filter((b) => !b.hidden)
    expect(left.map((b) => b.dataset.ui)).toEqual([
      'zoom-out',
      'zoom',
      'zoom-in',
      'mini',
    ])
  })
})

describe('keys', () => {
  test('⌘S saves now, ⌘E exports a PNG, C opens the chat; neither reaches the browser', () => {
    const onAction = vi.fn()
    const v = showScene(scene([]), { onAction })
    v.cv.el.focus()
    expect(key('s', { metaKey: true }).defaultPrevented).toBe(true)
    expect(onAction).toHaveBeenLastCalledWith('save', expect.anything())
    expect(key('e', { ctrlKey: true }).defaultPrevented).toBe(true)
    expect(onAction).toHaveBeenLastCalledWith('export-png', expect.anything())
    key('c')
    expect(onAction).toHaveBeenLastCalledWith('chat', expect.anything())
    key('m')
    expect(v.cv.getTool()).toBe('mark')
  })

  test('C does nothing while typing elsewhere on the page', () => {
    const onAction = vi.fn()
    showScene(scene([]), { onAction })
    const box = document.createElement('textarea')
    document.body.append(box)
    box.focus()
    key('c')
    expect(onAction).not.toHaveBeenCalled()
  })
})

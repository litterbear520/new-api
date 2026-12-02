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
import {
  cleanUp,
  frameItem,
  groupItem,
  picture,
  scene,
  showScene,
} from './canvas-fixture'
import { key } from './canvas-page.fixture'

/*
 * The bars in the replica's places: the tools along the bottom middle
 * (C-52) and, at the bottom left, background, layers, undo, redo, zoom
 * out, the zoom and zoom in (C-57), with the minimap there too and no
 * second zoom bar. ⌘S saves now, ⌘E exports, C opens the chat (C-49,
 * C-50); M is still 圈选.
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
  test('the replica’s order, 圈选 after the hand, export last; names as tips', () => {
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
      'export',
    ])
    expect(button(v.cv, 'export').getAttribute('aria-label')).toBe('Export')
    expect(button(v.cv, 'ellipse').getAttribute('aria-label')).toBe(
      'Ellipse (O)'
    )
  })

  test('only looking: select, hand, 圈选 and export stay', () => {
    const v = showScene(scene([]), { readOnly: true })
    const left = [
      ...v.cv.el.querySelectorAll<HTMLButtonElement>('.bd-cv-tools > button'),
    ].filter((b) => !b.hidden)
    expect(left.map((b) => b.dataset.ui ?? b.dataset.tool)).toEqual([
      'select',
      'hand',
      'mark',
      'export',
    ])
  })

  test('export asks the page for the export of the latest set, once a set has a finished picture', () => {
    const onAction = vi.fn()
    const v = showScene(scene([]), { onAction })
    expect(button(v.cv, 'export').disabled).toBe(true)
    v.set(scene([frameItem('f'), picture('a', { frameId: 'f' })]))
    expect(button(v.cv, 'export').disabled).toBe(false)
    button(v.cv, 'export').click()
    expect(onAction).toHaveBeenCalledWith('export-latest', expect.anything())
  })

  test('a finished picture in a group inside a set turns export on; one in a group of its own does not', () => {
    const v = showScene(
      scene([groupItem('loose'), picture('a', { frameId: 'loose' })])
    )
    expect(button(v.cv, 'export').disabled).toBe(true)
    v.set(
      scene([
        frameItem('f'),
        groupItem('g', { frameId: 'f' }),
        picture('b', { frameId: 'g' }),
      ])
    )
    expect(button(v.cv, 'export').disabled).toBe(false)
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
  test('⌘S saves now, ⌘E exports, C opens the chat; neither reaches the browser', () => {
    const onAction = vi.fn()
    const v = showScene(scene([]), { onAction })
    v.cv.el.focus()
    expect(key('s', { metaKey: true }).defaultPrevented).toBe(true)
    expect(onAction).toHaveBeenLastCalledWith('save', expect.anything())
    expect(key('e', { ctrlKey: true }).defaultPrevented).toBe(true)
    expect(onAction).toHaveBeenLastCalledWith(
      'export-latest',
      expect.anything()
    )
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

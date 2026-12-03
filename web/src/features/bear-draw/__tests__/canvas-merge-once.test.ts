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

import zh from '@/i18n/locales/zh.json'

import { canvasLabels } from '../components/canvas/canvas-labels'
import { createContainer, setHidden, setLocked } from '../lib/scene/ops'
import type { ImageRef } from '../types'
import {
  cleanUp,
  frameItem,
  groupItem,
  picture,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { control, controls, showing } from './canvas-picture-bar.fixture'
import { canvas2d } from './canvas-pixels-split.fixture'

/*
 * 合并图层 on the canvas asks the scene's one rule (F): a group holding a
 * frame is not offered, one holding a hidden locked member says why, and
 * one merge runs at a time.
 */

vi.mock('../lib/picture-raster', () => ({
  drawLook: vi.fn(async () => ({ id: 'look', width: 1 }) as never),
}))

const zhT = ((k: string) =>
  (zh.translation as Record<string, string>)[k] ?? k) as unknown as TFunction

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  canvas2d()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

const toast = (cv: { el: HTMLElement }) => {
  const el = cv.el.querySelector('.bd-cv-toast')
  return el?.classList.contains('is-on') ? (el.textContent ?? '') : ''
}

describe('合并图层 asks the scene (F)', () => {
  test('pressed twice quickly: stored once, merged once, said merged and no failure', async () => {
    const pending: Array<(ref: ImageRef) => void> = []
    const v = showScene(
      scene([
        shapeItem('s1', { x: 0, y: 0 }),
        textItem('t1', { x: 100, y: 0, text: 'hi' }),
      ]),
      {
        camera: { x: 0, y: 0, s: 0.5 },
        labels: canvasLabels(zhT),
        storePicture: () =>
          new Promise<ImageRef>((resolve) => pending.push(resolve)),
      }
    )
    await showing(v.cv, ['s1', 't1'])
    const btn = control(v.cv, '合并图层')
    btn.click()
    btn.click()
    await waitFor(() => pending.length === 1)
    await new Promise((r) => setTimeout(r, 20))
    expect(pending).toHaveLength(1)
    pending[0]({ id: 'img-1', w: 200, h: 100 })
    await waitFor(() => v.edits.length === 1)
    await new Promise((r) => setTimeout(r, 20))
    expect(toast(v.cv)).toBe('已合并成一张图')
    expect(v.scene().items.map((it) => it.label)).toEqual(['合并图层'])
  })

  test('another selection made while its code loads: what was pressed on is merged, the rest stays', async () => {
    const v = showScene(
      scene([
        shapeItem('b', { x: 0, y: 0 }),
        shapeItem('c', { x: 100, y: 0 }),
        shapeItem('d', { x: 0, y: 200 }),
        shapeItem('e', { x: 100, y: 200 }),
      ]),
      {
        camera: { x: 0, y: 0, s: 0.5 },
        labels: canvasLabels(zhT),
        storePicture: async () => ({ id: 'merged-img', w: 200, h: 100 }),
      }
    )
    await showing(v.cv, ['b', 'c'])
    control(v.cv, '合并图层').click()
    v.cv.select(['d', 'e'])
    await waitFor(() => v.edits.length === 1)
    const items = v.scene().items
    const names = items.map((it) => (it.kind === 'image' ? it.label : it.id))
    expect(names.sort()).toEqual(['d', 'e', '合并图层'])
    // Over the box of b and c.
    expect(items.find((it) => it.kind === 'image')).toMatchObject({
      x: 0,
      y: 0,
    })
  })

  test('another project shown while its code loads: nothing is merged there', async () => {
    const store = vi.fn(async () => ({ id: 'merged-img', w: 200, h: 100 }))
    const v = showScene(
      scene([shapeItem('b', { x: 0, y: 0 }), shapeItem('c', { x: 100, y: 0 })]),
      {
        camera: { x: 0, y: 0, s: 0.5 },
        labels: canvasLabels(zhT),
        storePicture: store,
      }
    )
    await showing(v.cv, ['b', 'c'])
    control(v.cv, '合并图层').click()
    const other = scene([
      shapeItem('b', { x: 0, y: 0 }),
      shapeItem('c', { x: 100, y: 0 }),
    ])
    v.cv.reset(other, null)
    await new Promise((r) => setTimeout(r, 50))
    expect(store).not.toHaveBeenCalled()
    expect(v.edits).toHaveLength(0)
  })

  test('a group holding a frame: not offered, the frame stays', async () => {
    const base = scene([
      frameItem('f1', { layoutMode: 'manual', origin: 'user', w: 400, h: 300 }),
      picture('p1', {
        frameId: 'f1',
        x: 20,
        y: 20,
        natural: { w: 100, h: 100 },
      }),
      shapeItem('s1', { x: 500, y: 0 }),
      shapeItem('s2', { x: 800, y: 0 }),
    ])
    const v = showScene(createContainer(base, ['f1', 's1'], 'group', 'g1'), {
      camera: { x: 0, y: 0, s: 0.25 },
      labels: canvasLabels(zhT),
      storePicture: async () => ({ id: 'merged-img', w: 400, h: 300 }),
    })
    await showing(v.cv, ['g1', 's2'])
    expect(controls(v.cv)).not.toContain('合并图层')
  })

  test('a group with a hidden locked member: offered, and it says why it does not merge', async () => {
    let s = scene([
      groupItem('g1'),
      shapeItem('vis', { frameId: 'g1', x: 0, y: 0 }),
      shapeItem('hid', { frameId: 'g1', x: 50, y: 0 }),
      shapeItem('other', { x: 200, y: 0 }),
    ])
    s = setHidden(setLocked(s, 'hid', true), ['hid'], true)
    const store = vi.fn(async () => ({ id: 'merged-img', w: 300, h: 100 }))
    const v = showScene(s, {
      camera: { x: 0, y: 0, s: 0.5 },
      labels: canvasLabels(zhT),
      storePicture: store,
    })
    await showing(v.cv, ['g1', 'other'])
    control(v.cv, '合并图层').click()
    await waitFor(() => toast(v.cv) === '选中的元素里有锁定的，解锁后才能合并')
    expect(store).not.toHaveBeenCalled()
    expect(v.edits).toHaveLength(0)
  })
})

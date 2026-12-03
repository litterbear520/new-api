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
import { writeToolPrefs } from '../lib/canvas/image-tools'
import type { CanvasApi, CanvasOptions } from '../lib/canvas/types'
import { setLocked } from '../lib/scene/ops'
import type { ImageRef } from '../types'
import {
  cleanUp,
  elOf,
  picture,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { control, showing } from './canvas-picture-bar.fixture'
import { canvas2d } from './canvas-pixels-split.fixture'

/*
 * What the picture tools' tips say beyond their name (12-03): 改文字 that
 * it reads first for a small chat fee, 拆分图层 that it is free here, the
 * seven that fill the chat's box that the user sends; on the bar and in
 * 更多图片工具, not in 自定义工具栏. 合并图层 says it is free, and while it
 * merges a toast says so until it ends, however it ends.
 */

vi.mock('../lib/picture-raster', () => ({
  drawLook: vi.fn(async () => ({ id: 'look', width: 1 }) as never),
}))

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  canvas2d()
})
afterEach(() => {
  cleanUp()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const zhT = ((k: string, o?: Record<string, unknown>) =>
  ((zh.translation as Record<string, string>)[k] ?? k).replaceAll(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => String(o?.[name])
  )) as unknown as TFunction

const hooks: Partial<CanvasOptions> = {
  quickEdit: async () => ({ status: 'cancelled' }),
  readText: async () => ({ status: 'cancelled' }),
  editText: async () => ({ status: 'cancelled' }),
  storePicture: async () => ({ id: 'img-new', w: 8, h: 8 }),
}

function canvas(opts: Partial<CanvasOptions> = {}) {
  return showScene(scene([picture('a', { x: 200, y: 100 })]), {
    camera: { x: 0, y: 0, s: 0.5 },
    labels: canvasLabels(zhT),
    ...hooks,
    ...opts,
  })
}

/** The tips of 更多图片工具's items, by name. */
function menuTips(cv: CanvasApi): Record<string, string> {
  control(cv, '更多图片工具').click()
  return Object.fromEntries(
    [...cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item')].map((b) => [
      b.querySelector('span')?.textContent ?? '',
      b.title,
    ])
  )
}

const TIPS: Record<string, string> = {
  改文字: '改文字 · 先识字（扣少量对话费），再按修改画新图',
  拆分图层: '拆分图层 · 仅限纯色背景，本地拆分不扣钱',
  变清晰: '变清晰 · 填入对话，由你发送',
  去背景: '去背景 · 填入对话，由你发送',
  扩图改比例: '扩图改比例 · 填入对话，由你发送',
  智能消除: '智能消除 · 填入对话，由你发送',
  多角度: '多角度 · 填入对话，由你发送',
  移动物体: '移动物体 · 填入对话，由你发送',
  实物效果: '实物效果 · 填入对话，由你发送',
}

describe('the picture tools’ tips (12-03)', () => {
  test('on the bar: 改文字, 拆分图层 and the seven say what they do; the others their name; each still read by its name', async () => {
    writeToolPrefs({
      pins: ['editText', 'splitLayers', 'upscale', 'mockup', 'crop'],
      names: true,
    })
    const v = canvas()
    await showing(v.cv, ['a'])
    for (const name of ['改文字', '拆分图层', '变清晰', '实物效果']) {
      expect(control(v.cv, name).title).toBe(TIPS[name])
      expect(control(v.cv, name).getAttribute('aria-label')).toBe(name)
    }
    expect(control(v.cv, '裁剪').title).toBe('裁剪')
    expect(control(v.cv, '快捷编辑').title).toBe('快捷编辑')
  })

  test('in 更多图片工具: the same tips on its items', async () => {
    writeToolPrefs({ pins: [], names: true })
    const v = canvas()
    await showing(v.cv, ['a'])
    const tips = menuTips(v.cv)
    for (const [name, tip] of Object.entries(TIPS)) {
      expect(tips[name], name).toBe(tip)
    }
    expect(tips['裁剪']).toBe('')
    expect(tips['自定义工具栏']).toBe('')
  })

  test('in 自定义工具栏: no tips', async () => {
    writeToolPrefs({ pins: ['editText', 'upscale'], names: true })
    const v = canvas()
    await showing(v.cv, ['a'])
    control(v.cv, '更多图片工具').click()
    ;[...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item')]
      .find((b) => b.textContent === '自定义工具栏')
      ?.click()
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    )
    const dlg = document.querySelector('[role="dialog"]')
    expect(dlg?.innerHTML).not.toContain('填入对话')
    expect(dlg?.innerHTML).not.toContain('先识字')
    expect(dlg?.innerHTML).not.toContain('本地拆分')
  })
})

const toastEl = (cv: CanvasApi) => cv.el.querySelector('.bd-cv-toast')
const toast = (cv: CanvasApi) => {
  const el = toastEl(cv)
  return el?.classList.contains('is-on') ? (el.textContent ?? '') : ''
}

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

/** A shape and some words, selected; storing waits until answered. */
async function twoSelected(opts: Partial<CanvasOptions> = {}) {
  const pending: Array<{
    ok: (ref: ImageRef) => void
    fail: (err: Error) => void
  }> = []
  const v = showScene(
    scene([
      shapeItem('s1', { x: 0, y: 0 }),
      textItem('t1', { x: 100, y: 0, text: 'hi' }),
    ]),
    {
      camera: { x: 0, y: 0, s: 0.5 },
      labels: canvasLabels(zhT),
      storePicture: () =>
        new Promise<ImageRef>((ok, fail) => pending.push({ ok, fail })),
      ...opts,
    }
  )
  await showing(v.cv, ['s1', 't1'])
  return { ...v, pending }
}

describe('合并图层 says it is free, and how it goes (12-03)', () => {
  test('its tip, on the bar and in the menu', async () => {
    const v = await twoSelected()
    const tip = '合并图层 · 合成一张图，不扣钱'
    expect(control(v.cv, '合并图层').title).toBe(tip)
    expect(control(v.cv, '合并图层').getAttribute('aria-label')).toBe(
      '合并图层'
    )
    elOf(v.cv, 's1')?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    )
    const item = [
      ...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
    ].find((b) => b.querySelector('span')?.textContent === '合并图层')
    expect(item?.title).toBe(tip)
  })

  test('merged: 正在合并图层… while it works, then 已合并成一张图', async () => {
    const v = await twoSelected()
    control(v.cv, '合并图层').click()
    await waitFor(() => v.pending.length === 1)
    expect(toast(v.cv)).toBe('正在合并图层…')
    v.pending[0].ok({ id: 'img-1', w: 200, h: 100 })
    await waitFor(() => v.edits.length === 1)
    await waitFor(() => toast(v.cv) !== '正在合并图层…')
    expect(toast(v.cv)).toBe('已合并成一张图')
  })

  test('failed: the merging toast gives way to why', async () => {
    const v = await twoSelected()
    vi.stubGlobal('reportError', vi.fn())
    control(v.cv, '合并图层').click()
    await waitFor(() => v.pending.length === 1)
    expect(toast(v.cv)).toBe('正在合并图层…')
    v.pending[0].fail(new Error('full'))
    await waitFor(() => toast(v.cv) !== '正在合并图层…')
    expect(toast(v.cv)).toBe('没能合并，画布没有改动')
    expect(v.edits).toHaveLength(0)
  })

  test('stopped (locked meanwhile): the merging toast gives way to why', async () => {
    const v = await twoSelected()
    control(v.cv, '合并图层').click()
    await waitFor(() => v.pending.length === 1)
    v.set(setLocked(v.scene(), ['t1'], true))
    v.pending[0].ok({ id: 'img-1', w: 200, h: 100 })
    await waitFor(() => toast(v.cv) !== '正在合并图层…')
    expect(toast(v.cv)).toBe('没能合并，画布没有改动')
    expect(v.scene().items.map((it) => it.id)).toEqual(['s1', 't1'])
  })

  test('another project meanwhile: the merging toast goes, nothing more is said', async () => {
    const v = await twoSelected()
    control(v.cv, '合并图层').click()
    await waitFor(() => v.pending.length === 1)
    v.cv.reset(scene([picture('x', { x: 0, y: 0 })]), null)
    v.pending[0].ok({ id: 'img-1', w: 200, h: 100 })
    await waitFor(() => toast(v.cv) !== '正在合并图层…')
    expect(toast(v.cv)).toBe('')
    expect(v.edits).toHaveLength(0)
  })
})

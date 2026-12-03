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

import { runCanvasAction } from '../components/canvas/canvas-actions'
import { canvasLabels } from '../components/canvas/canvas-labels'
import { IMAGE_TOOLS, writeToolPrefs } from '../lib/canvas/image-tools'
import type {
  ActionPayload,
  CanvasApi,
  CanvasOptions,
} from '../lib/canvas/types'
import type { Project } from '../types'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import {
  control,
  controls,
  menuItems,
  showing,
  tb,
} from './canvas-picture-bar.fixture'

/*
 * The seven picture tools that fill the chat's box (M-01 … M-07): each
 * does what 接着改 does and puts its own sentence into the box for the
 * user to send; nothing is drawn or sent. No tool says 即将上线 on the
 * bar, in 更多 or in 自定义工具栏 any more.
 */

const zhT = ((k: string, o?: Record<string, unknown>) =>
  ((zh.translation as Record<string, string>)[k] ?? k).replaceAll(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => String(o?.[name])
  )) as unknown as TFunction

/** The sentences as the user picked them (12-03), by tool. */
const SENTENCES: Record<string, string> = {
  变清晰: '把这张图变清晰，构图、文字和主体保持不变。',
  去背景: '去掉这张图的背景，只留主体，边缘保留细节，做成透明背景。',
  扩图改比例: '把这张图扩到新的比例，主体不变，背景自然延伸。新的比例：',
  智能消除: '去掉图里不需要的东西，按周围画面自然补好背景。要去掉：',
  多角度: '保留主体的样子、颜色和细节，换个角度来画。新的角度：',
  移动物体: '把图里的物体移到新位置，其余保持不变，原来的位置按周围画面补好。移动什么、移到哪里：',
  实物效果: '把这张图放到实物上，保留图案细节，贴合实物的角度、材质和光线。实物是：',
}

let fetchSpy: ReturnType<typeof vi.fn>

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  fetchSpy = vi.fn()
  vi.stubGlobal('fetch', fetchSpy)
})
afterEach(() => {
  cleanUp()
  localStorage.clear()
  vi.unstubAllGlobals()
})

/** Picture a in Chinese; what the page is asked to do is kept. */
function canvas(
  readOnly: false | 'pictures' = false,
  opts: Partial<CanvasOptions> = {}
) {
  const acts: Array<[string, ActionPayload]> = []
  const v = showScene(scene([picture('a', { x: 200, y: 100 })]), {
    camera: { x: 0, y: 0, s: 0.5 },
    labels: canvasLabels(zhT),
    readOnly,
    size: readOnly ? [390, 700] : [1000, 600],
    onAction: (id, p) => {
      acts.push([id, p])
      return false
    },
    ...opts,
  })
  return { ...v, acts }
}

function fromMore(cv: CanvasApi, name: string) {
  control(cv, '更多图片工具').click()
  const item = [
    ...cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
  ].find((b) => b.querySelector('span')?.textContent === name)
  if (!item) throw new Error(`no tool ${name}: ${menuItems(cv).join(', ')}`)
  item.click()
}

describe('each tool puts its sentence into the chat’s box', () => {
  test.each([false, 'pictures'] as const)(
    'readOnly %s: 接着改 with the sentence, nothing changed, nothing sent',
    async (readOnly) => {
      const v = canvas(readOnly)
      for (const [name, sentence] of Object.entries(SENTENCES)) {
        await showing(v.cv, ['a'])
        v.acts.length = 0
        fromMore(v.cv, name)
        expect(v.acts.map(([id]) => id)).toEqual(['edit'])
        const p = v.acts[0][1]
        expect(p.image?.id).toBe('a')
        expect(p.prompt).toBe(sentence)
      }
      expect(v.edits).toHaveLength(0)
      expect(fetchSpy).not.toHaveBeenCalled()
    }
  )

  test('pinned to the bar, the tool does the same', async () => {
    writeToolPrefs({ pins: ['removeBg'], names: true })
    const v = canvas()
    await showing(v.cv, ['a'])
    control(v.cv, '去背景').click()
    expect(v.acts).toEqual([
      ['edit', expect.objectContaining({ prompt: SENTENCES.去背景 })],
    ])
  })

  test('the page: 接着改 of that picture with the sentence', () => {
    const onEdit = vi.fn()
    const it = picture('a')
    const handled = runCanvasAction(
      {
        project: {} as Project,
        cb: {
          onEdit,
          onMarked: vi.fn(),
          onUpload: vi.fn(),
          onExport: vi.fn(),
        },
        cv: {} as CanvasApi,
        t: zhT,
        pickFiles: vi.fn(),
      },
      'edit',
      { ids: ['a'], kind: 'image', images: [it], image: it, prompt: '一句话' }
    )
    expect(handled).toBe(false)
    expect(onEdit).toHaveBeenCalledWith(['a'], '一句话')
  })

  test('the seven sentences are in all 7 languages, each its own', () => {
    const L = canvasLabels(zhT)
    expect(Object.values(L.toolPrompts)).toEqual(Object.values(SENTENCES))
  })
})

describe('no tool says 即将上线 any more', () => {
  const hooks = {
    quickEdit: async () => ({ status: 'cancelled' as const }),
    readText: async () => ({ status: 'cancelled' as const }),
    editText: async () => ({ status: 'cancelled' as const }),
    storePicture: async () => ({ id: 'img-new', w: 8, h: 8 }),
  }

  test('with what the page gives, all 13 work on the bar, in 更多 and in 自定义工具栏', async () => {
    writeToolPrefs({ pins: [...IMAGE_TOOLS], names: true })
    const v = canvas(false, hooks)
    await showing(v.cv, ['a'])
    const names = IMAGE_TOOLS.map((id) => canvasLabels(zhT).toolNames[id])
    expect(controls(v.cv).slice(0, 14)).toEqual(['快捷编辑', ...names])
    // Each under its own name; the tip may say more after it.
    for (const name of ['快捷编辑', ...names]) {
      expect(control(v.cv, name).title.split(' · ')[0]).toBe(name)
    }
    expect(tb(v.cv).textContent).not.toContain('即将上线')
    writeToolPrefs({ pins: [], names: true })
    cleanUp()
    const w = canvas(false, hooks)
    await showing(w.cv, ['a'])
    control(w.cv, '更多图片工具').click()
    expect(menuItems(w.cv).slice(0, 13)).toEqual(names)
    expect(w.cv.el.querySelector('.bd-cv-menu kbd')).toBeNull()
    ;[...w.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item')]
      .find((b) => b.textContent === '自定义工具栏')
      ?.click()
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    )
    const dlg = document.querySelector('[role="dialog"]')
    expect(dlg?.textContent).not.toContain('即将上线')
    expect(dlg?.querySelectorAll('[data-choice]')).toHaveLength(13)
  })

  test('the labels have no 即将上线 to say', () => {
    expect(Object.values(canvasLabels(zhT))).not.toContain('即将上线')
    expect(zh.translation).not.toHaveProperty(['Coming soon'])
  })
})

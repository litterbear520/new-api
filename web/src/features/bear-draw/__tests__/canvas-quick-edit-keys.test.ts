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
import { withWord } from '../lib/canvas/quick-edit'
import type {
  CanvasApi,
  QuickEditRequest,
  QuickEditResult,
} from '../lib/canvas/types'
import type { Ratio } from '../types'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import { control, nextFrame, showing } from './canvas-picture-bar.fixture'

/*
 * 快捷编辑's keys, words and button (12-03): Enter draws as the button does
 * (Shift+Enter starts a line, an input method's Enter picks its word);
 * a word of a group takes the place of that group's last one while the
 * words still end with it; the button says what the picture is likely
 * to cost when that is known.
 */

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})
afterEach(() => {
  cleanUp()
  vi.unstubAllGlobals()
})

const zhT = ((k: string, o?: Record<string, unknown>) =>
  ((zh.translation as Record<string, string>)[k] ?? k).replaceAll(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => String(o?.[name])
  )) as unknown as TFunction

/** Picture a (800 × 600 at 200, 100) at half size; quickEdit waits until answered. */
function quick(opts: Parameters<typeof showScene>[1] = {}) {
  const asked: Array<{
    request: QuickEditRequest
    answer: (r: QuickEditResult) => void
  }> = []
  const v = showScene(
    scene([picture('a', { x: 200, y: 100, w: 800, h: 600 })]),
    {
      camera: { x: 0, y: 0, s: 0.5 },
      labels: canvasLabels(zhT),
      quickEdit: (request) =>
        new Promise((answer) => asked.push({ request, answer })),
      ...opts,
    }
  )
  return { ...v, asked }
}

const panel = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('section.bd-cv-quick')
const box = (cv: CanvasApi) => {
  const ta = panel(cv)?.querySelector('textarea')
  if (!ta) throw new Error('no box')
  return ta
}
const run = (cv: CanvasApi) => {
  const b = panel(cv)?.querySelector<HTMLButtonElement>('.bd-cv-quick-run')
  if (!b) throw new Error('no button')
  return b
}

function type(cv: CanvasApi, text: string) {
  const ta = box(cv)
  ta.value = text
  ta.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Picks `word` from the group `name`. */
function pick(cv: CanvasApi, name: string, word: string) {
  const group = [
    ...(panel(cv)?.querySelectorAll<HTMLButtonElement>(
      '.bd-cv-quick-trigger'
    ) ?? []),
  ].find((b) => b.textContent === name)
  if (!group) throw new Error(`no group ${name}`)
  group.click()
  const b = [
    ...(panel(cv)?.querySelectorAll<HTMLButtonElement>(
      '[role="group"] button'
    ) ?? []),
  ].find((x) => x.textContent === word)
  if (!b) throw new Error(`no word ${word}`)
  b.click()
}

/** An Enter in the box; whether the box kept it (no line would start). */
function enter(cv: CanvasApi, opts: KeyboardEventInit = {}) {
  const e = new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    cancelable: true,
    ...opts,
  })
  box(cv).dispatchEvent(e)
  return e
}

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

async function opening(v: ReturnType<typeof quick>) {
  await showing(v.cv, ['a'])
  control(v.cv, '快捷编辑').click()
  await waitFor(() => !!panel(v.cv))
  await nextFrame()
}

describe('Enter (12-03)', () => {
  test('Enter draws as 开始画 does, once', async () => {
    const v = quick()
    await opening(v)
    type(v.cv, '换成夜景')
    const e = enter(v.cv)
    expect(e.defaultPrevented).toBe(true)
    expect(v.asked).toHaveLength(1)
    expect(v.asked[0].request.text).toBe('换成夜景')
    expect(panel(v.cv)?.hidden).toBe(true)
    enter(v.cv)
    expect(v.asked).toHaveLength(1)
  })

  test('Shift+Enter starts a line and draws nothing', async () => {
    const v = quick()
    await opening(v)
    type(v.cv, '换成夜景')
    const e = enter(v.cv, { shiftKey: true })
    expect(e.defaultPrevented).toBe(false)
    expect(v.asked).toHaveLength(0)
  })

  test('the Enter that picks an input method’s word draws nothing', async () => {
    const v = quick()
    await opening(v)
    type(v.cv, '换成夜景')
    expect(enter(v.cv, { isComposing: true }).defaultPrevented).toBe(false)
    expect(enter(v.cv, { keyCode: 229 }).defaultPrevented).toBe(false)
    expect(v.asked).toHaveLength(0)
  })

  test('nothing typed, or only spaces: Enter does nothing', async () => {
    const v = quick()
    await opening(v)
    enter(v.cv)
    type(v.cv, '   ')
    enter(v.cv)
    expect(v.asked).toHaveLength(0)
    expect(panel(v.cv)?.hidden).toBe(false)
  })
})

describe('the words of a group (12-03)', () => {
  test('another word of the same group takes the place of the last one', async () => {
    const v = quick()
    await opening(v)
    type(v.cv, '一只猫')
    pick(v.cv, '配色', '暖色调')
    expect(box(v.cv).value).toBe('一只猫，暖色调')
    pick(v.cv, '配色', '冷色调')
    expect(box(v.cv).value).toBe('一只猫，冷色调')
    pick(v.cv, '配色', '黑白')
    expect(box(v.cv).value).toBe('一只猫，黑白')
  })

  test('a word of another group goes after it', async () => {
    const v = quick()
    await opening(v)
    pick(v.cv, '配色', '暖色调')
    pick(v.cv, '风格', '水彩')
    expect(box(v.cv).value).toBe('暖色调，水彩')
    pick(v.cv, '风格', '线稿')
    expect(box(v.cv).value).toBe('暖色调，线稿')
    // 暖色调 no longer ends the words: 冷色调 goes after them.
    pick(v.cv, '配色', '冷色调')
    expect(box(v.cv).value).toBe('暖色调，线稿，冷色调')
  })

  test('changed by the user since: the word goes after, nothing is replaced', async () => {
    const v = quick()
    await opening(v)
    pick(v.cv, '配色', '暖色调')
    type(v.cv, '暖色调偏橙')
    pick(v.cv, '配色', '冷色调')
    expect(box(v.cv).value).toBe('暖色调偏橙，冷色调')
    // Ends with the last word, but as part of the user's own.
    type(v.cv, '很冷色调')
    pick(v.cv, '配色', '黑白')
    expect(box(v.cv).value).toBe('很冷色调，黑白')
  })

  test('no doubled comma: a comma, full stop or spaces at the end go first', async () => {
    const v = quick()
    await opening(v)
    for (const typed of [
      '一只猫，',
      '一只猫,',
      '一只猫。',
      '一只猫， ',
      '一只猫，，',
    ]) {
      type(v.cv, typed)
      pick(v.cv, '背景', '纯白背景')
      expect(box(v.cv).value).toBe('一只猫，纯白背景')
    }
  })

  test('the rule, in any language’s join', () => {
    expect(withWord('', 'Warm tones', undefined, ', ')).toBe('Warm tones')
    expect(withWord('Cat, Warm tones', 'Cool tones', 'Warm tones', ', ')).toBe(
      'Cat, Cool tones'
    )
    expect(withWord('Cat,', 'Cool tones', undefined, ', ')).toBe(
      'Cat, Cool tones'
    )
    expect(withWord('很暖色调', '冷色调', '暖色调', '，')).toBe(
      '很暖色调，冷色调'
    )
    expect(withWord('暖色调 ', '冷色调', '暖色调', '，')).toBe('冷色调')
  })
})

describe('what 开始画 is likely to cost (12-03)', () => {
  test('known: 开始画 · ≈ the cost, asked at the new picture’s ratio', async () => {
    const asked: Ratio[] = []
    const v = quick({
      estimateEdit: (ratio) => {
        asked.push(ratio)
        return 0.016
      },
      formatCost: (usd) => `$${usd.toFixed(3)}`,
    })
    await opening(v)
    expect(run(v.cv).textContent).toBe('开始画 · ≈$0.016')
    expect(asked.at(-1)).toBe('4:3')
  })

  test('not known: 开始画 1 张, as before', async () => {
    const v = quick({ estimateEdit: () => null })
    await opening(v)
    expect(run(v.cv).textContent).toBe('开始画 1 张')
    cleanUp()
    const w = quick()
    await opening(w)
    expect(run(w.cv).textContent).toBe('开始画 1 张')
  })
})

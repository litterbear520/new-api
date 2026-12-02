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
import type { Item } from '../types'
import {
  drag,
  frameItem,
  groupItem,
  pointer,
  scene,
  shapeItem,
  textItem,
} from './canvas-fixture'
import {
  closePages,
  key,
  menuOf,
  openPage,
  pick,
  project,
  redo,
  saved,
  shown,
  undo,
} from './canvas-page.fixture'

/*
 * Every command is one step of 撤销 (C-35): done, then ⌘Z, the project's
 * objects are as they were; ⌘⇧Z makes it again the same.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
}))

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  closePages()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

const start = () =>
  scene([
    shapeItem('s'),
    textItem('t', { x: 400 }),
    groupItem('g'),
    shapeItem('m1', { frameId: 'g', x: 1000 }),
    shapeItem('m2', { frameId: 'g', x: 1300 }),
    frameItem('f', {
      y: 2000,
      origin: 'user',
      layoutMode: undefined,
      color: '#fff',
    }),
    shapeItem('in', { frameId: 'f', x: 100, y: 2100 }),
  ])

function copyPaste(cv: CanvasApi) {
  const data = new Map<string, string>()
  const cb = {
    files: [],
    get types() {
      return [...data.keys()]
    },
    getData: (t: string) => data.get(t) ?? '',
    setData: (t: string, v: string) => void data.set(t, v),
  }
  for (const type of ['copy', 'paste']) {
    const e = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(e, 'clipboardData', { value: cb })
    cv.el.dispatchEvent(e)
  }
}

const handle = (cv: CanvasApi, sel: string) => {
  const h = cv.el.querySelector(sel)
  if (!h) throw new Error(`no ${sel}`)
  return h
}

/** Each command: what is selected for it, and how it is given. */
const COMMANDS: Array<[string, string[], (cv: CanvasApi) => void]> = [
  ['group', ['s', 't'], () => key('g', { metaKey: true })],
  ['ungroup', ['g'], () => key('g', { metaKey: true, shiftKey: true })],
  [
    'front',
    ['s'],
    () => key('}', { code: 'BracketRight', metaKey: true, shiftKey: true }),
  ],
  ['forward', ['s'], () => key(']', { code: 'BracketRight', metaKey: true })],
  ['backward', ['t'], () => key('[', { code: 'BracketLeft', metaKey: true })],
  [
    'back',
    ['t'],
    () => key('{', { code: 'BracketLeft', metaKey: true, shiftKey: true }),
  ],
  [
    'lock',
    ['s'],
    (cv) => {
      menuOf(cv, shown(cv, 's'))
      pick(cv, 'Lock')
    },
  ],
  ['duplicate', ['g'], () => key('d', { metaKey: true })],
  ['paste', ['s', 'g'], copyPaste],
  ['nudge', ['s', 't'], () => key('ArrowRight', { shiftKey: true })],
  ['delete', ['s', 'g'], () => key('Delete')],
  [
    'auto arrange',
    ['s', 't'],
    (cv) => {
      menuOf(cv, shown(cv, 's'))
      pick(cv, 'Auto arrange')
    },
  ],
  ['delete frame', ['f'], () => key('Delete')],
  [
    'delete frame and contents',
    ['f'],
    (cv) => {
      menuOf(cv, handle(cv, '[data-cv-title="f"]'))
      pick(cv, 'Delete frame and contents')
    },
  ],
  [
    'resize',
    ['s'],
    (cv) =>
      drag(cv, handle(cv, '[data-cv-handle="se"]'), [220, 145], [300, 200]),
  ],
  [
    'rotate',
    ['s'],
    (cv) => {
      const h = handle(cv, '[data-cv-rotate]')
      pointer(h, 'pointerdown', 110, -50)
      pointer(cv.el, 'pointermove', 300, 72)
      pointer(cv.el, 'pointerup', 300, 72)
    },
  ],
]

describe('each command is one step', () => {
  test.each(COMMANDS)(
    '%s: undone, the objects are as they were',
    (_, sel, run) => {
      const { cv } = openPage([project('p1', start())])
      const before: readonly Item[] = saved()
      cv.select(sel)
      cv.el.focus()
      run(cv)
      const after = saved()
      expect(after).not.toEqual(before)
      cv.el.focus()
      undo()
      expect(saved()).toEqual(before)
      redo()
      expect(saved()).toEqual(after)
    }
  )

  test('grouping undone and made again gives the same group, selected', () => {
    const { cv } = openPage([project('p1', start())])
    cv.select(['s', 't'])
    cv.el.focus()
    key('g', { metaKey: true })
    const grouped = saved()
    const id = cv.getSelection()[0]
    undo()
    expect(cv.getSelection().sort()).toEqual(['s', 't'])
    redo()
    expect(saved()).toEqual(grouped)
    expect(cv.getSelection()).toEqual([id])
  })
})

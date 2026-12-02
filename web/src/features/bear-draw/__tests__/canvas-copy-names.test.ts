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
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { images } from '../lib/canvas-model'
import { picture, scene } from './canvas-fixture'
import {
  closePages,
  key,
  openPage,
  project,
  saved,
} from './canvas-page.fixture'

/*
 * A copy of a picture (⌘D, ⌘C ⌘V) is a picture of its own: it gets a name
 * no other picture has, as 「图片 N」 by its place among the pictures (the
 * chat's @ list and the planner call pictures by name), and copying an
 * uploaded picture does not pull the view to the copy as an upload does.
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
  vi.restoreAllMocks()
})

const labels = () =>
  images({ v: 2, background: null, items: saved() }).map((it) => it.label)

function clipboard() {
  const data = new Map<string, string>()
  return {
    files: [] as File[],
    get types() {
      return [...data.keys()]
    },
    getData: (t: string) => data.get(t) ?? '',
    setData: (t: string, v: string) => {
      data.set(t, v)
    },
  }
}

function fire(type: 'copy' | 'paste', cb: ReturnType<typeof clipboard>) {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(e, 'clipboardData', { value: cb })
  ;(document.activeElement ?? document.body).dispatchEvent(e)
}

test('a copy of an uploaded picture gets its own name and does not pull the view', () => {
  const s = scene([
    picture('up', { label: 'photo', meta: { upload: true } }),
    picture('drawn', { x: 1000, label: 'Picture 2' }),
  ])
  const { cv } = openPage([project('p1', s)])
  const focus = vi.spyOn(cv, 'focus')
  cv.select(['up'])
  cv.el.focus()
  key('d', { metaKey: true })
  expect(labels()).toEqual(['photo', 'Picture 2', 'Picture 3'])
  const copy = images({ v: 2, background: null, items: saved() })[2]
  expect(cv.getSelection()).toEqual([copy.id])
  expect(focus).not.toHaveBeenCalled()

  const cb = clipboard()
  fire('copy', cb)
  fire('paste', cb)
  expect(labels()).toEqual(['photo', 'Picture 2', 'Picture 3', 'Picture 4'])
  expect(new Set(labels()).size).toBe(4)
  expect(focus).not.toHaveBeenCalled()
})

test('pictures uploaded from outside still pull the view to them', () => {
  const s = scene([picture('a')])
  const { cv } = openPage([project('p1', s)])
  const focus = vi.spyOn(cv, 'focus')
  useBearDrawStore.getState().updateProject('p1', (p) => ({
    ...p,
    scene: scene([
      ...p.scene.items,
      picture('new', { x: 3000, meta: { upload: true } }),
    ]),
  }))
  expect(focus).toHaveBeenCalledWith(['new'], { animate: true })
})

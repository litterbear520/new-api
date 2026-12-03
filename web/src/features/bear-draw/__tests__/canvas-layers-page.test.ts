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

import { findProject } from '@/stores/bear-draw-store'

import type { CanvasApi } from '../lib/canvas/types'
import { drawLook } from '../lib/picture-raster'
import { loadProjects, saveProject } from '../lib/storage'
import type { Item, Project } from '../types'
import { picture, scene, shapeItem, textItem } from './canvas-fixture'
import {
  closePages,
  openPage,
  project,
  redo,
  saved,
  undo,
} from './canvas-page.fixture'
import { control, showing } from './canvas-picture-bar.fixture'
import { canvas2d, pixelsFixture, raster } from './canvas-pixels-split.fixture'
import { fakeIndexedDb, type Row } from './fake-indexed-db'

/*
 * 拆分图层 and 合并图层 on the project page (M-33, M-34): each is one step
 * of 撤销 there, and what it made is in the project as saved and read
 * back (a reload). Pictures are stored by a fake; their pixels are the
 * replica's fixture.
 */

const store = vi.hoisted(() => ({ n: 0 }))

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
}))
vi.mock('../lib/picture-raster', () => ({ drawLook: vi.fn() }))
vi.mock('../lib/attachments', () => ({
  storePicture: vi.fn(async (png: Blob) => {
    const [w, h] = (await png.text()).split('x').map(Number)
    return { id: `stored-${++store.n}`, w, h }
  }),
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))

beforeEach(() => {
  store.n = 0
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  vi.stubGlobal('indexedDB', fakeIndexedDb(new Map<string, Row>()))
  canvas2d()
})
afterEach(() => {
  closePages()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

function fromMore(cv: CanvasApi, name: string) {
  control(cv, 'More image tools').click()
  const item = [
    ...cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
  ].find((b) => b.querySelector('span')?.textContent === name)
  if (!item) throw new Error(`no ${name}`)
  item.click()
}

/** What a reload shows: the project saved, then read back. */
async function reloaded(id: string): Promise<readonly Item[]> {
  await saveProject(1, findProject(id) as Project, null)
  const back = (await loadProjects(1)).find((p) => p.id === id)
  return back?.scene.items ?? []
}

const place = (items: readonly Item[]) =>
  items.map((it) => ({
    id: it.id,
    x: it.x,
    y: it.y,
    w: Math.round(it.w),
    h: Math.round(it.h),
    label: it.label,
    file: it.kind === 'image' ? it.img?.id : undefined,
  }))

describe('on the page', () => {
  test('拆分图层: one ⌘Z brings the picture back, ⌘⇧Z the layers; after a reload the layers are there', async () => {
    raster(pixelsFixture())
    const { cv } = openPage([
      project(
        'p1',
        scene([picture('a', { x: 200, y: 100, natural: { w: 800, h: 540 } })])
      ),
    ])
    const before = saved()
    await showing(cv, ['a'])
    fromMore(cv, 'Split into layers')
    await waitFor(() => saved().length === 3)
    const after = saved()
    expect(after.map((it) => it.label)).toEqual([
      'Background layer',
      'Subject 1',
      'Subject 2',
    ])
    cv.el.focus()
    undo()
    expect(saved()).toEqual(before)
    redo()
    expect(place(saved())).toEqual(place(after))
    expect(vi.mocked(drawLook)).toHaveBeenCalledTimes(1)
    expect(place(await reloaded('p1'))).toEqual(place(after))
  })

  test('合并图层: one ⌘Z brings the objects back; after a reload the merged picture is there', async () => {
    const { cv } = openPage([
      project(
        'p2',
        scene([
          picture('a', { natural: { w: 400, h: 300 } }),
          shapeItem('s', { x: 100, y: 100 }),
          textItem('t', { x: 200, y: 50 }),
        ])
      ),
    ])
    vi.mocked(drawLook).mockImplementation(
      async () => ({ id: 'look', width: 1 }) as never
    )
    const before = saved('p2')
    await showing(cv, ['a', 's', 't'])
    control(cv, 'Merge layers').click()
    await waitFor(() => saved('p2').length === 1)
    const after = saved('p2')
    expect(after[0]).toMatchObject({ kind: 'image', label: 'Merge layers' })
    cv.el.focus()
    undo()
    expect(saved('p2')).toEqual(before)
    redo()
    expect(place(saved('p2'))).toEqual(place(after))
    expect(place(await reloaded('p2'))).toEqual(place(after))
  })
})

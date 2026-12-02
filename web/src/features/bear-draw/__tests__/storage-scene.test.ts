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
import { act, renderHook, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { useBearDrawPersistence } from '../hooks/use-persistence'
import { buildSystemPrompt } from '../lib/agent/prompt'
import {
  addFrame,
  deleteImage,
  frame,
  image,
  images,
  imagesIn,
  type NewImage,
} from '../lib/canvas-model'
import { editImage, editScene } from '../lib/project-edit'
import { legacyFromScene } from '../lib/scene/migrate'
import { adjustItem } from '../lib/scene/ops'
import {
  imageIdsOf,
  loadProjectRecord,
  loadProjectRecords,
  saveProject,
} from '../lib/storage'
import type { CanvasGroup, CanvasNode, Project, Scene } from '../types'
import { cleanUp, drawnBox, showScene } from './canvas-fixture'
import { fakeIndexedDb, type Row } from './fake-indexed-db'

/*
 * Stored records before and after the scene, through the real storage code
 * on a small stand-in for IndexedDB (jsdom has none).
 */

const rows = new Map<string, Row>()

vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/draw/lib/storage', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/storage')>()),
  loadRooms: vi.fn(async () => []),
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
vi.stubGlobal(
  'BroadcastChannel',
  class {
    addEventListener() {}
    postMessage() {}
    close() {}
  }
)
vi.stubGlobal('indexedDB', fakeIndexedDb(rows))

const node = (id: string, over: Partial<CanvasNode> = {}): CanvasNode => ({
  id,
  groupId: 'f1',
  status: 'ready',
  img: { id: `img-${id}`, w: 800, h: 800 },
  w: 800,
  h: 800,
  label: id,
  meta: {},
  ...over,
})

const groups: CanvasGroup[] = [
  {
    id: 'f1',
    title: '主图',
    subtitle: '2 · 淘宝',
    x: 100,
    y: 50,
    children: ['a', 'b'],
  },
]
const nodes: CanvasNode[] = [
  node('a'),
  node('b'),
  node('free', { groupId: null, x: 0, y: 3000 }),
]

/** A record as the page stored it before the scene. */
const oldRecord = (over: Row = {}): Row => ({
  id: 'p1',
  uid: 1,
  rev: 1,
  title: '保温杯',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [
    { id: 'u1', role: 'user', at: 1, mode: 'agent', text: 'hi', refs: [] },
  ],
  transcript: [],
  groups,
  nodes,
  camera: null,
  ...over,
})

const box = (scene: Scene, id: string) => {
  const it = scene.items.find((x) => x.id === id)
  return it && { x: it.x, y: it.y, w: it.w, h: it.h }
}

async function opened(id = 'p1') {
  const record = await loadProjectRecord(id)
  if (!record) throw new Error(`${id} is not stored`)
  return record
}

beforeEach(() => {
  rows.clear()
  localStorage.clear()
  vi.mocked(toast.warning).mockClear()
  useBearDrawStore.setState({
    uid: null,
    loaded: false,
    projects: [],
    live: {},
  })
})

describe('reading a stored project', () => {
  test('an old record opens as a scene, every picture where the old canvas showed it', async () => {
    rows.set('p1', oldRecord())
    const { project } = await opened()
    expect(box(project.scene, 'f1')).toEqual({ x: 100, y: 50, w: 1712, h: 880 })
    expect(box(project.scene, 'a')).toEqual({ x: 140, y: 90, w: 800, h: 800 })
    expect(box(project.scene, 'b')).toEqual({ x: 972, y: 90, w: 800, h: 800 })
    expect(box(project.scene, 'free')).toEqual({
      x: 0,
      y: 3000,
      w: 800,
      h: 800,
    })
    expect(images(project.scene).map((n) => n.img?.id)).toEqual([
      'img-a',
      'img-b',
      'img-free',
    ])
    expect(project).not.toHaveProperty('groups')
    expect(project).not.toHaveProperty('nodes')
  })

  test('every tab reads the same scene from the same old record', async () => {
    rows.set('p1', oldRecord())
    const [one] = await loadProjectRecords(1)
    const two = await opened()
    expect(one.project.scene).toEqual(two.project.scene)
  })

  test('a stored scene is used over the old fields; what is no canvas object is dropped', async () => {
    const pic = {
      id: 'n1',
      kind: 'image',
      x: 0,
      y: 0,
      w: 400,
      h: 400,
      label: 'n1',
      status: 'ready',
      img: { id: 'img-n1', w: 400, h: 400 },
      natural: { w: 400, h: 400 },
      meta: {},
    }
    const scene = {
      v: 2,
      background: '#ffffff',
      items: [
        pic,
        { kind: 'image' },
        { id: 'v1', kind: 'video' },
        'junk',
        null,
      ],
    }
    rows.set('p1', oldRecord({ scene }))
    const { project } = await opened()
    expect(project.scene).toEqual({ v: 2, background: '#ffffff', items: [pic] })
  })

  test('a picture missing fields the page reads still shows', async () => {
    const pic = {
      id: 'n1',
      kind: 'image',
      x: 0,
      y: 0,
      w: 400,
      h: 300,
      img: { id: 'img-n1', w: 800, h: 600 },
    }
    rows.set('p1', oldRecord({ scene: { v: 2, items: [pic] } }))
    const { project } = await opened()
    // Not sized by the user: the box follows the stored picture's size.
    expect(image(project.scene, 'n1')).toEqual({
      ...pic,
      w: 800,
      h: 600,
      label: '',
      status: 'ready',
      natural: { w: 800, h: 600 },
      meta: {},
    })
    expect(project.scene.background).toBeNull()
  })

  test('a frame stored before frames knew who made them: an auto one is a set, any other drawn by hand', async () => {
    const frameRow = (id: string, over: Row = {}): Row => ({
      id,
      kind: 'frame',
      x: 0,
      y: id === 'auto' ? 0 : 2000,
      w: 600,
      h: 400,
      ...over,
    })
    rows.set(
      'p1',
      oldRecord({
        scene: {
          v: 2,
          background: null,
          items: [
            frameRow('auto', { layoutMode: 'auto' }),
            frameRow('manual', { layoutMode: 'manual' }),
            frameRow('none'),
            frameRow('kept', { layoutMode: 'auto', origin: 'user' }),
          ],
        },
      })
    )
    const { project } = await opened()
    expect(
      ['auto', 'manual', 'none', 'kept'].map(
        (id) => frame(project.scene, id)?.origin
      )
    ).toEqual(['set', 'user', 'user', 'user'])
  })

  test('the sets of a record from before the scene are sets', async () => {
    rows.set('p1', oldRecord())
    const { project } = await opened()
    expect(frame(project.scene, 'f1')?.origin).toBe('set')
  })

  test('a picture of a record from before the scene missing its details still goes to the planner', async () => {
    const { meta: _meta, ...bare } = node('a')
    rows.set('p1', oldRecord({ nodes: [bare, node('b')] }))
    const { project } = await opened()
    expect(image(project.scene, 'a')?.meta).toEqual({})
    expect(buildSystemPrompt({ skills: [], project, brand: null })).toContain(
      '- a「a」'
    )
  })

  describe('a damaged scene keeps what can be shown', () => {
    const framed = {
      id: 'f1',
      kind: 'frame',
      x: 0,
      y: 0,
      w: 1712,
      h: 880,
      title: '主图',
      layoutMode: 'auto',
    }
    const stored = (id: string, over: Row = {}): Row => ({
      id,
      kind: 'image',
      x: 40,
      y: 40,
      w: 800,
      h: 800,
      frameId: 'f1',
      label: id,
      status: 'ready',
      img: { id: `img-${id}`, w: 800, h: 800 },
      natural: { w: 800, h: 800 },
      meta: {},
      ...over,
    })
    const read = async (...items: Row[]) => {
      rows.set('p1', oldRecord({ scene: { v: 2, background: null, items } }))
      return (await opened()).project.scene
    }

    test.each([
      ['no w and h', { w: undefined, h: undefined }],
      ['w 0', { w: 0 }],
      ['h NaN', { h: Number.NaN }],
      ['w null', { w: null, sized: true }],
    ])(
      'a picture with %s takes the box of its pixel size, in its frame',
      async (_n, over) => {
        const scene = await read(
          framed,
          stored('a'),
          stored('b', { x: 872, ...over })
        )
        expect(box(scene, 'b')).toEqual({ x: 872, y: 40, w: 800, h: 800 })
        expect(images(scene).map((it) => it.id)).toEqual(['a', 'b'])
      }
    )

    test('a scene of only a picture without a box still shows it', async () => {
      const scene = await read(
        stored('a', { frameId: undefined, w: undefined })
      )
      expect(images(scene).map((it) => it.img?.id)).toEqual(['img-a'])
    })

    test('a bad pixel size takes the stored picture’s, else the box’s', async () => {
      const scene = await read(
        stored('a', {
          frameId: undefined,
          sized: true,
          w: 400,
          h: 300,
          natural: { w: 800, h: Infinity },
          img: { id: 'f', w: 800, h: 600 },
        }),
        stored('b', {
          frameId: undefined,
          w: 400,
          h: 300,
          natural: 'x',
          img: undefined,
          status: 'failed',
        })
      )
      expect(image(scene, 'a')).toMatchObject({
        natural: { w: 800, h: 600 },
        w: 400,
        h: 300,
      })
      expect(image(scene, 'b')).toMatchObject({
        natural: { w: 400, h: 300 },
        w: 400,
        h: 300,
      })
    })

    test('two pictures of different files under one id both stay', async () => {
      const scene = await read(
        stored('a', { frameId: undefined }),
        stored('a', {
          frameId: undefined,
          x: 900,
          img: { id: 'img-other', w: 800, h: 800 },
        })
      )
      expect(images(scene).map((it) => [it.id, it.img?.id])).toEqual([
        ['a', 'img-a'],
        ['a-2', 'img-other'],
      ])
    })

    test('a rotation that is no number is dropped, and opening the canvas changes nothing', async () => {
      const scene = await read(
        framed,
        stored('a', { rotation: 'abc' }),
        stored('b', { x: 872 })
      )
      expect(image(scene, 'a')).not.toHaveProperty('rotation')
      const p = (await opened()).project
      try {
        const { cv, edits } = showScene(p.scene)
        expect(drawnBox(cv, 'a')).toMatchObject({ x: image(p.scene, 'a')?.x })
        expect(edits).toEqual([])
      } finally {
        cleanUp()
      }
    })

    test('an auto frame without a usable size keeps its pictures and fits them again', async () => {
      const scene = await read(
        { ...framed, w: null },
        stored('a'),
        stored('b', { x: 872 })
      )
      expect(scene.items.map((it) => [it.id, it.frameId ?? null])).toEqual([
        ['f1', null],
        ['a', 'f1'],
        ['b', 'f1'],
      ])
      expect(box(scene, 'f1')).toEqual({ x: 0, y: 0, w: 1712, h: 880 })
    })

    test('the page only opening a repaired project writes nothing', async () => {
      await read(
        framed,
        stored('a', { rotation: 'abc', w: 0 }),
        stored('a', { img: { id: 'x', w: 1, h: 1 } })
      )
      const before = structuredClone(rows.get('p1'))
      const hook = renderHook(() => useBearDrawPersistence(1))
      await waitFor(() => expect(hook.result.current).toBe('ready'))
      await new Promise((resolve) => setTimeout(resolve, 900))
      expect(rows.get('p1')).toEqual(before)
      hook.unmount()
    })
  })

  test.each([
    ['not an object', 'oops'],
    ['without a list', { v: 2, items: 'x' }],
    ['with nothing usable left', { v: 2, items: [{ id: 1 }, 'x'] }],
  ])('a scene %s gives way to the old fields', async (_name, scene) => {
    rows.set('p1', oldRecord({ scene }))
    const { project } = await opened()
    expect(images(project.scene).map((n) => n.id)).toEqual(['a', 'b', 'free'])
  })

  test('an emptied scene stays empty: pictures deleted since do not come back', async () => {
    rows.set('p1', oldRecord({ scene: { v: 2, background: null, items: [] } }))
    const { project } = await opened()
    expect(project.scene.items).toEqual([])
  })

  test('a scene past the editing limit keeps every picture', async () => {
    const items = Array.from({ length: 1001 }, (_, i) => ({
      id: `n${i}`,
      kind: 'image',
      x: i * 900,
      y: 0,
      w: 800,
      h: 800,
      label: '',
      status: 'ready',
      natural: { w: 800, h: 800 },
      meta: {},
    }))
    rows.set('p1', oldRecord({ scene: { v: 2, background: null, items } }))
    const { project } = await opened()
    expect(images(project.scene)).toHaveLength(1001)
  })

  test('the pictures a project refers to are those on its canvas', async () => {
    const pic = {
      id: 'n1',
      kind: 'image',
      x: 0,
      y: 0,
      w: 400,
      h: 400,
      label: 'n1',
      status: 'ready',
      img: { id: 'img-new', w: 400, h: 400 },
      natural: { w: 400, h: 400 },
      meta: {},
    }
    rows.set(
      'p1',
      oldRecord({ scene: { v: 2, background: null, items: [pic] } })
    )
    const { project } = await opened()
    expect([...imageIdsOf(project)]).toEqual(['img-new'])
  })
})

describe('writing a project', () => {
  test('the scene is stored with a checksum of the old fields; an old record’s groups and nodes come out as they were', async () => {
    rows.set('p1', oldRecord())
    const { project, rev } = await opened()
    const edited = { ...project, title: '改名' }
    expect(await saveProject(1, edited, rev)).toEqual({ ok: true, rev: 2 })
    const row = rows.get('p1')
    expect(row?.scene).toEqual(project.scene)
    expect(row?.legacySum).toEqual(expect.any(String))
    expect(row?.groups).toEqual(groups)
    expect(row?.nodes).toEqual(nodes)
    expect(row?.title).toBe('改名')
  })

  test('a project made with the scene is stored with its frames and pictures in the old fields too', async () => {
    const scene: Scene = addFrame(
      { v: 2, background: null, items: [] },
      { id: 'f1', title: '主图' },
      [
        {
          id: 'n1',
          status: 'pending',
          natural: { w: 800, h: 800 },
          label: 'n1',
          meta: {},
        },
      ]
    )
    const p: Project = {
      id: 'p2',
      title: 'new',
      createdAt: 1,
      updatedAt: 1,
      cost: 0,
      messages: [],
      transcript: [],
      scene,
    }
    await saveProject(1, p, null)
    const groups = [{ id: 'f1', title: '主图', x: 0, y: 0, children: ['n1'] }]
    const nodes = [
      {
        id: 'n1',
        groupId: 'f1',
        status: 'pending',
        w: 800,
        h: 800,
        label: 'n1',
        meta: {},
      },
    ]
    expect(rows.get('p2')).toEqual({
      ...p,
      groups,
      nodes,
      legacySum: expect.any(String),
      rev: 1,
      uid: 1,
    })
    // Written from the scene each time: a picture deleted is gone there too.
    const without = { ...scene, items: scene.items.slice(0, 1) }
    await saveProject(1, { ...p, scene: without }, 1)
    expect(rows.get('p2')).toMatchObject({
      groups: [{ ...groups[0], children: [] }],
      nodes: [],
      rev: 2,
    })
  })
})

describe('the page with an old record', () => {
  async function openPage() {
    const hook = renderHook(() => useBearDrawPersistence(1))
    await waitFor(() => expect(hook.result.current).toBe('ready'))
    return hook
  }

  test('only opened, it is not written back', async () => {
    // A picture left drawing: the page shows it failed, but stores nothing.
    const drawing = node('b', { status: 'pending', img: undefined })
    rows.set('p1', oldRecord({ nodes: [node('a'), drawing, nodes[2]] }))
    const stored = structuredClone(rows.get('p1'))
    await openPage()
    const shown = findProject('p1')
    expect(shown && image(shown.scene, 'b')?.status).toBe('failed')
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(rows.get('p1')).toEqual(stored)
  })

  test('two tabs change it at once: a moved picture and a new set both stay', async () => {
    rows.set('p1', oldRecord())
    await openPage()

    // Tab A, reading the same record, moves b out of its frame and saves.
    const a = await opened()
    const moved = adjustItem(a.project.scene, 'b', { x: 5000, y: 0 })
    await saveProject(1, { ...a.project, scene: moved }, a.rev)

    // This tab's drawing puts a new set on the canvas meanwhile.
    act(() =>
      editScene('p1', (s) =>
        addFrame(s, { id: 'f2', title: '详情页' }, [
          {
            id: 'n1',
            status: 'pending',
            natural: { w: 800, h: 800 },
            label: 'n1',
            meta: {},
          },
        ])
      )
    )
    await waitFor(() => expect(rows.get('p1')?.rev).toBe(3), { timeout: 3000 })

    const row = rows.get('p1') as Row & { scene: Scene }
    for (const scene of [row.scene, findProject('p1')?.scene]) {
      if (!scene) throw new Error('no scene')
      expect(image(scene, 'b')).toMatchObject({ x: 5000, y: 0 })
      expect(image(scene, 'b')?.frameId).toBeUndefined()
      expect(imagesIn(scene, 'f1').map((n) => n.id)).toEqual(['a'])
      expect(frame(scene, 'f2')?.title).toBe('详情页')
      expect(imagesIn(scene, 'f2').map((n) => n.id)).toEqual(['n1'])
    }
    expect({ groups: row.groups, nodes: row.nodes }).toEqual(
      legacyFromScene(row.scene)
    )
  })
})

describe('a picture arriving here while another tab changed its frame', () => {
  const pic = (id: string, more: Partial<NewImage> = {}): NewImage => ({
    id,
    status: 'ready',
    img: { id: `img-${id}`, w: 800, h: 800 },
    natural: { w: 800, h: 800 },
    label: id,
    meta: {},
    ...more,
  })
  const scene0 = addFrame(
    { v: 2, background: null, items: [] },
    { id: 'f1', title: '主图', subtitle: '3 · 淘宝' },
    [
      pic('a', {
        status: 'pending',
        img: undefined,
        natural: { w: 1024, h: 1024 },
      }),
      pic('b'),
      pic('c'),
    ]
  )

  /** This tab draws a (planned 1024×1024, it comes at 1536×1024) while `other` saves. */
  async function arrives(other: (s: Scene) => Scene) {
    rows.set('p1', oldRecord({ groups: [], nodes: [], scene: scene0 }))
    const hook = renderHook(() => useBearDrawPersistence(1))
    await waitFor(() => expect(hook.result.current).toBe('ready'))
    act(() =>
      useBearDrawStore.getState().setLive('p1', { phase: 'draw', since: 1 })
    )
    const there = await opened()
    await saveProject(
      1,
      { ...there.project, scene: other(there.project.scene) },
      there.rev
    )
    const img = { id: 'i1', w: 1536, h: 1024 }
    act(() =>
      editImage('p1', 'a', (n) => ({
        ...n,
        status: 'ready',
        img,
        natural: { w: img.w, h: img.h },
      }))
    )
    await waitFor(() => expect(rows.get('p1')?.rev).toBe(3), { timeout: 3000 })
    hook.unmount()
    const stored = (await opened()).project.scene
    const shown = findProject('p1')?.scene
    for (const s of [stored, shown]) {
      expect(s && image(s, 'a')).toMatchObject({
        status: 'ready',
        img,
        w: 1200,
        h: 800,
      })
    }
    expect(vi.mocked(toast.warning)).not.toHaveBeenCalled()
    return stored
  }

  test('the other tab deleted another picture of the frame: both stay', async () => {
    const s = await arrives((x) => deleteImage(x, 'c'))
    expect(imagesIn(s, 'f1').map((it) => it.id)).toEqual(['a', 'b'])
    expect(frame(s, 'f1')?.subtitle).toBe('2 · 淘宝')
  })

  test('the other tab moved the frame: both stay', async () => {
    const s = await arrives((x) => adjustItem(x, 'f1', { x: 500, y: 300 }))
    expect(frame(s, 'f1')).toMatchObject({ x: 500, y: 300 })
    expect(image(s, 'a')).toMatchObject({ x: 540, y: 340 })
  })

  test('the other tab renamed the frame: both stay', async () => {
    const s = await arrives((x) => adjustItem(x, 'f1', { title: '新名字' }))
    expect(frame(s, 'f1')?.title).toBe('新名字')
  })
})

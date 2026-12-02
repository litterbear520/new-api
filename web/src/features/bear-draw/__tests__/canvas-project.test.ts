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
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import {
  type CanvasViewProps,
  connectCanvas,
} from '../components/canvas/use-canvas-view'
import {
  addFrame,
  frame,
  image,
  imagesIn,
  orderFrame,
  updateImage,
} from '../lib/canvas-model'
import { editScene } from '../lib/project-edit'
import { sceneFromLegacy } from '../lib/scene/migrate'
import type { CanvasGroup, CanvasNode, Project, TextItem } from '../types'
import { drag, drawnBox, elOf, pointer } from './canvas-fixture'

/*
 * The canvas on the project page: it shows the project's scene from the
 * store, writes the user's moves into the project on release, and shows
 * every change of the project at once. Was the sync layer's tests.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))

/** Picture files: none in memory until loadImageUrl reads them. */
const files = new Map<string, string>()
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) =>
    files.get(`${id}:${variant}`) ?? null,
  loadImageUrl: async (id: string, variant: string) => {
    const url = `blob:${id}-${variant}`
    files.set(`${id}:${variant}`, url)
    return url
  },
}))

const node = (id: string, over: Partial<CanvasNode> = {}): CanvasNode => ({
  id,
  groupId: 'g1',
  status: 'ready',
  img: { id: `img-${id}`, w: 1024, h: 1024 },
  w: 1024,
  h: 1024,
  label: id,
  meta: {},
  ...over,
})

const set = (id: string, nodes: CanvasNode[], x = 0, y = 0): CanvasGroup => ({
  id,
  title: '淘宝主图',
  subtitle: `${nodes.length} · 淘宝`,
  x,
  y,
  children: nodes.filter((n) => n.groupId === id).map((n) => n.id),
})

function project(
  nodes: CanvasNode[],
  groups: CanvasGroup[] = [set('g1', nodes)]
): Project {
  return {
    id: 'p1',
    title: 'Set',
    createdAt: 1,
    updatedAt: 100,
    cost: 0,
    messages: [],
    transcript: [],
    scene: sceneFromLegacy(groups, nodes),
    camera: { x: 0, y: 0, s: 1 },
  }
}

const now = () => {
  const p = findProject('p1')
  if (!p) throw new Error('no project')
  return p
}
const edit = (fn: (p: Project) => Project) =>
  useBearDrawStore.getState().updateProject('p1', fn)

const opened: Array<() => void> = []

/** The project page with the canvas open on p1 (React shows each new project). */
function open(first: Project, over: Partial<CanvasViewProps> = {}) {
  useBearDrawStore.setState({ uid: null, loaded: false, projects: [] })
  useBearDrawStore.getState().init(1, [first])
  let resize = () => {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resize = cb
      }
      observe() {}
      disconnect() {}
    }
  )
  const root = document.createElement('div')
  document.body.append(root)
  const props: Omit<CanvasViewProps, 'project'> = {
    onEdit: vi.fn(),
    onMarked: vi.fn(),
    onUpload: vi.fn(),
    onExport: vi.fn(),
    ...over,
  }
  const view = connectCanvas(root, {
    props: () => ({ ...props, project: findProject('p1') ?? first }),
    t: () => ((k: string) => k) as unknown as TFunction,
    pickFiles: vi.fn(),
  })
  const { cv } = view
  Object.defineProperty(cv.el, 'clientWidth', { value: 1000 })
  Object.defineProperty(cv.el, 'clientHeight', { value: 600 })
  resize()
  const stop = useBearDrawStore.subscribe(() => {
    const p = findProject('p1')
    if (p) view.link.show(p)
  })
  opened.push(() => {
    stop()
    view.destroy()
  })
  return { cv, view }
}

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  for (const close of opened.splice(0)) close()
  document.body.replaceChildren()
  files.clear()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

const rest = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** The camera is reported once it rests (170 + 250 ms); a busy machine is slower. */
const WAIT = { timeout: 3000 }
const ids = (list: readonly { id: string }[]) => list.map((it) => it.id)

describe('opening a project', () => {
  test('only looking writes nothing: not the scene, not the camera', async () => {
    const nodes = [
      node('a', { w: 1536, h: 1024 }),
      node('b', { dw: 300 }),
      node('c', { groupId: 'g2' }),
      node('free', { groupId: null }),
    ]
    // Frames without a place: the old canvas put them below everything.
    const p = {
      ...project(nodes, [set('g1', nodes), set('g2', nodes)]),
      camera: null,
    }
    open(p)
    await rest(500)
    expect(now()).toBe(findProject('p1'))
    expect(now().scene).toBe(p.scene)
    expect(now().camera).toBeNull()
  })

  test('edits that leave the canvas alone (the chat) do not touch it; a new picture after them shows', () => {
    const { cv } = open(project([node('a')]))
    const setScene = vi.spyOn(cv, 'setScene')
    for (let i = 1; i <= 5; i++) {
      edit((p) => ({
        ...p,
        transcript: [...p.transcript, { role: 'user', content: `line ${i}` }],
      }))
    }
    expect(setScene).not.toHaveBeenCalled()
    editScene('p1', (s) =>
      addFrame(s, { id: 'g2' }, [
        {
          id: 'n1',
          status: 'pending',
          natural: { w: 800, h: 800 },
          label: 'n1',
          meta: {},
        },
      ])
    )
    expect(setScene).toHaveBeenCalledTimes(1)
    expect(elOf(cv, 'n1')).not.toBeNull()
  })
})

describe('the user changes the canvas', () => {
  test('a camera move is saved without changing updatedAt; after a fit the saved camera goes', async () => {
    const { cv } = open(project([node('a')]))
    cv.el.dispatchEvent(
      new WheelEvent('wheel', {
        deltaX: 40,
        deltaY: 20,
        bubbles: true,
        cancelable: true,
      })
    )
    await vi.waitFor(
      () => expect(now().camera).toEqual({ x: -40, y: -20, s: 1 }),
      WAIT
    )
    expect(now().updatedAt).toBe(100)
    cv.fit()
    await vi.waitFor(() => expect(now().camera).toBeNull(), WAIT)
  })

  test('a camera move just before the canvas closes is saved', async () => {
    // Codex CAMERA-CLOSE (the live canvas lost it too).
    const { cv, view } = open(project([node('a')]))
    cv.el.dispatchEvent(
      new WheelEvent('wheel', { deltaY: 45, bubbles: true, cancelable: true })
    )
    await rest(60)
    view.destroy()
    expect(now().camera).toEqual({ x: 0, y: -45, s: 1 })
    expect(now().updatedAt).toBe(100)
  })

  test('a camera move just before another project opens is saved to the project it was made in', async () => {
    const p2: Project = {
      ...project([node('z')]),
      id: 'p2',
      camera: { x: 7, y: 8, s: 1 },
    }
    useBearDrawStore.setState({ uid: null, loaded: false, projects: [] })
    useBearDrawStore.getState().init(1, [project([node('a')]), p2])
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      }
    )
    // The page shows one project at a time, the newest of it.
    let showing = 'p1'
    const root = document.createElement('div')
    document.body.append(root)
    const view = connectCanvas(root, {
      props: () => ({
        onEdit: vi.fn(),
        onMarked: vi.fn(),
        onUpload: vi.fn(),
        onExport: vi.fn(),
        project: findProject(showing) ?? p2,
      }),
      t: () => ((k: string) => k) as unknown as TFunction,
      pickFiles: vi.fn(),
    })
    opened.push(() => view.destroy())
    const { cv } = view
    cv.el.dispatchEvent(
      new WheelEvent('wheel', { deltaY: 45, bubbles: true, cancelable: true })
    )
    await rest(60)
    showing = 'p2'
    view.link.show(p2)
    expect(now().camera).toEqual({ x: 0, y: -45, s: 1 })
    expect(findProject('p2')?.camera).toEqual({ x: 7, y: 8, s: 1 })
    expect(cv.getCamera()).toEqual({ x: 7, y: 8, s: 1 })
  })

  test('a picture dragged out of its frame is saved as a free picture, on release, without changing updatedAt', () => {
    const { cv } = open(project([node('a'), node('b')]))
    const before = now()
    const b = elOf(cv, 'b')
    if (!b) throw new Error('no picture')
    drag(cv, b, [1600, 500], [3600, 2500], false)
    expect(now()).toBe(before)
    pointer(cv.el, 'pointerup', 3600, 2500)
    const p = now()
    expect(ids(imagesIn(p.scene, 'g1'))).toEqual(['a'])
    expect(image(p.scene, 'b')).toMatchObject({ x: 1096 + 2000, y: 40 + 2000 })
    expect(image(p.scene, 'b')?.frameId).toBeUndefined()
    expect(frame(p.scene, 'g1')?.subtitle).toBe('1 · 淘宝')
    expect(p.updatedAt).toBe(100)
    expect(drawnBox(cv, 'b')).toMatchObject({ x: 3096, y: 2040 })
  })

  test('a picture dragged into another frame is saved there, in its place', () => {
    const nodes = [node('a'), node('b'), node('c', { groupId: 'g2' })]
    const { cv } = open(
      project(nodes, [set('g1', nodes), set('g2', nodes, 0, 3000)])
    )
    const c = elOf(cv, 'c')
    if (!c) throw new Error('no picture')
    // c onto the end of g1's row.
    drag(cv, c, [500, 3500], [2100, 500])
    expect(ids(imagesIn(now().scene, 'g1'))).toEqual(['a', 'b', 'c'])
    expect(imagesIn(now().scene, 'g2')).toEqual([])
    expect(frame(now().scene, 'g1')?.subtitle).toBe('3 · 淘宝')
    expect(drawnBox(cv, 'c')).toMatchObject({
      x: image(now().scene, 'c')?.x,
      y: 40,
    })
  })

  test('a picture the user resized keeps that width; the next one moves up', () => {
    const { cv } = open(project([node('a'), node('b')]))
    cv.select(['a'])
    const handle = cv.el.querySelector('[data-cv-handle="se"]')
    if (!handle) throw new Error('no handle')
    drag(cv, handle, [1064, 1064], [440, 440])
    expect(image(now().scene, 'a')).toMatchObject({
      sized: true,
      w: 400,
      h: 400,
    })
    expect(image(now().scene, 'b')?.x).toBe(40 + 400 + 32)
    expect(drawnBox(cv, 'b')?.x).toBe(40 + 400 + 32)
  })

  test('a text the user leaves alone stays as it is while a picture moves', () => {
    const note: TextItem = {
      id: 't1',
      kind: 'text',
      x: 5,
      y: 6,
      w: 100,
      h: 40,
      text: '备注',
      size: 32,
      color: '#000',
    }
    const p = project([node('a'), node('b')])
    const { cv } = open({
      ...p,
      scene: { ...p.scene, items: [...p.scene.items, note] },
    })
    expect(elOf(cv, 't1')?.textContent).toBe('备注')
    const b = elOf(cv, 'b')
    if (!b) throw new Error('no picture')
    drag(cv, b, [1600, 500], [3600, 2500])
    expect(now().scene.items.at(-1)).toBe(note)
  })

  test('a frame renamed on the canvas is an edit of the project', () => {
    const { cv } = open(project([node('a')]))
    const title = cv.el.querySelector<HTMLElement>('[data-cv-title="g1"]')
    title?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const name = title?.querySelector<HTMLElement>('.bd-cv-gt-name')
    if (!name) throw new Error('no title')
    name.textContent = '详情页'
    name.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(frame(now().scene, 'g1')?.title).toBe('详情页')
    expect(now().updatedAt).toBeGreaterThan(100)
    expect(
      cv.el.querySelector('[data-cv-title="g1"] .bd-cv-gt-name')?.textContent
    ).toBe('详情页')
  })

  test('only looking (a narrow card), nothing the user does is written', () => {
    const { cv } = open(project([node('a'), node('b')]), { readOnly: true })
    const before = now()
    const b = elOf(cv, 'b')
    if (!b) throw new Error('no picture')
    drag(cv, b, [1600, 500], [3600, 2500])
    cv.select(['b'])
    cv.el.focus()
    cv.el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })
    )
    expect(now().scene).toBe(before.scene)
  })
})

describe('the project changes while the canvas is open', () => {
  test('another tab puts a frame in another order; this page only pans, and the order stays', async () => {
    const { cv } = open(project([node('a'), node('b'), node('c')]))
    edit((p) => ({ ...p, scene: orderFrame(p.scene, 'g1', ['a', 'c', 'b']) }))
    const remote = now().scene
    expect((drawnBox(cv, 'c')?.x ?? 0) < (drawnBox(cv, 'b')?.x ?? 0)).toBe(true)
    cv.el.dispatchEvent(
      new WheelEvent('wheel', {
        deltaX: 50,
        deltaY: 25,
        bubbles: true,
        cancelable: true,
      })
    )
    await vi.waitFor(
      () => expect(now().camera).toEqual({ x: -50, y: -25, s: 1 }),
      WAIT
    )
    expect(now().scene).toBe(remote)
    expect(ids(imagesIn(now().scene, 'g1'))).toEqual(['a', 'c', 'b'])
  })

  test('a new set right after the user dragged a frame goes below the dragged frame', () => {
    const { cv } = open(project([node('a'), node('b')]))
    const title = cv.el.querySelector('[data-cv-title="g1"]')
    if (!title) throw new Error('no title')
    drag(cv, title, [10, -20], [10, 880])
    // The drawing adds its set the moment after.
    editScene('p1', (s) =>
      addFrame(s, { id: 'g2', title: '详情' }, [
        {
          id: 'n1',
          status: 'pending',
          natural: { w: 800, h: 800 },
          label: 'n1',
          meta: {},
        },
      ])
    )
    const g1 = frame(now().scene, 'g1')
    expect(g1).toMatchObject({ x: 0, y: 900 })
    expect(frame(now().scene, 'g2')).toMatchObject({
      x: 0,
      y: 900 + 1104 + 320,
    })
    expect(drawnBox(cv, 'g2')).toMatchObject({ x: 0, y: 900 + 1104 + 320 })
  })

  test('撤销 of a deleted set puts it back in its place', () => {
    const nodes = [node('a'), node('b', { groupId: 'g2' })]
    const { cv } = open(
      project(nodes, [set('g1', nodes), set('g2', nodes, 5000, 0)])
    )
    cv.select('g2')
    cv.el.focus()
    cv.el.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Delete',
        bubbles: true,
        cancelable: true,
      })
    )
    expect(elOf(cv, 'g2')).toBeNull()
    expect(frame(now().scene, 'g2')).toBeUndefined()
    const [message, opts] = vi.mocked(toast).mock.calls[0] as unknown as [
      string,
      { action: { onClick: () => void } },
    ]
    expect(message).toBe('Set deleted')
    opts.action.onClick()
    expect(drawnBox(cv, 'g2')).toMatchObject({ x: 5000, y: 0 })
    expect(drawnBox(cv, 'b')).toMatchObject({ x: 5040, y: 40 })
  })

  test('a picture whose file is read later shows, though the project did not change', async () => {
    const { cv } = open(project([node('a', { groupId: null, x: 0, y: 0 })]))
    expect(elOf(cv, 'a')?.dataset.status).toBe('pending')
    await vi.waitFor(() => expect(elOf(cv, 'a')?.dataset.status).toBe('ready'))
    expect(elOf(cv, 'a')?.querySelector('img')?.getAttribute('src')).toBe(
      'blob:img-a-thumb'
    )
  })

  test('a picture that finished drawing shows with its file', async () => {
    const { cv } = open(
      project([node('a', { status: 'pending', img: undefined })])
    )
    files.set('img-new:full', 'blob:new')
    edit((p) => ({
      ...p,
      scene: updateImage(p.scene, 'a', (it) => ({
        ...it,
        status: 'ready',
        img: { id: 'img-new', w: 1024, h: 1536 },
        natural: { w: 1024, h: 1536 },
      })),
    }))
    await vi.waitFor(() =>
      expect(elOf(cv, 'a')?.querySelector('img')?.getAttribute('src')).toBe(
        'blob:new'
      )
    )
    expect(drawnBox(cv, 'a')).toMatchObject({ h: 1536 })
  })

  test('pictures just uploaded get the camera', () => {
    const { cv } = open(project([node('a')]))
    const focus = vi.spyOn(cv, 'focus')
    editScene('p1', (s) =>
      addFrame(s, { id: 'up', title: 'Your pictures', platform: '__uploads' }, [
        {
          id: 'u1',
          status: 'ready',
          img: { id: 'img-u1', w: 800, h: 800 },
          natural: { w: 800, h: 800 },
          label: 'u1',
          meta: { upload: true },
        },
      ])
    )
    expect(focus).toHaveBeenCalledWith(['u1'], { animate: true })
  })
})

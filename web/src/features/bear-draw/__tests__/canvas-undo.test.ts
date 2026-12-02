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

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { clearCanvasHistory } from '../components/canvas/canvas-history'
import { connectCanvas } from '../components/canvas/use-canvas-view'
import { addFrame, image, updateImage } from '../lib/canvas-model'
import { editScene } from '../lib/project-edit'
import type { Item, Project, Scene, TextItem } from '../types'
import {
  drag,
  elOf,
  frameItem,
  picture,
  pointer,
  scene,
  selected,
  shapeItem,
  textItem,
} from './canvas-fixture'

/*
 * 撤销 and 重做 on the project page (inventory C-35, C-36): every edit the
 * canvas commits is a step, ⌘Z takes back the newest on the scene as it is
 * now (what the drawing wrote meanwhile stays), ⌘⇧Z makes it again; each
 * project keeps its own steps.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
}))

const project = (id: string, s: Scene): Project => ({
  id,
  title: id,
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: s,
  camera: { x: 0, y: 0, s: 1 },
})

const closers: Array<() => void> = []

/** The canvas on the project page, showing project `showing()`. */
function open(projects: Project[], opts: { readOnly?: boolean } = {}) {
  clearCanvasHistory()
  useBearDrawStore.setState({ uid: null, loaded: false, projects: [] })
  useBearDrawStore.getState().init(1, projects)
  let showing = projects[0].id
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
  const current = () => findProject(showing) ?? projects[0]
  const view = connectCanvas(root, {
    props: () => ({
      project: current(),
      readOnly: opts.readOnly,
      onEdit: vi.fn(),
      onMarked: vi.fn(),
      onUpload: vi.fn(),
      onExport: vi.fn(),
    }),
    t: () => ((k: string) => k) as unknown as TFunction,
    pickFiles: vi.fn(),
  })
  const { cv } = view
  Object.defineProperty(cv.el, 'clientWidth', { value: 1000 })
  Object.defineProperty(cv.el, 'clientHeight', { value: 600 })
  resize()
  const stop = useBearDrawStore.subscribe(() => view.link.show(current()))
  closers.push(() => {
    stop()
    view.destroy()
  })
  return {
    cv,
    /** The page moves to another project. */
    show: (id: string) => {
      showing = id
      view.link.show(current())
    },
  }
}

afterEach(() => {
  for (const close of closers.splice(0)) close()
  document.body.replaceChildren()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})

const items = (id = 'p1') => findProject(id)?.scene.items ?? []
const find = (id: string, pid = 'p1'): Item | undefined =>
  items(pid).find((it) => it.id === id)

function key(k: string, opts: KeyboardEventInit = {}) {
  ;(document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', {
      key: k,
      bubbles: true,
      cancelable: true,
      ...opts,
    })
  )
}
const undo = () => key('z', { metaKey: true })
const redo = () => key('z', { metaKey: true, shiftKey: true })

function el(cv: { el: HTMLElement }, id: string): HTMLElement {
  const e = elOf(cv as never, id)
  if (!e) throw new Error(`${id} not shown`)
  return e
}

describe('撤销 and 重做 from the keyboard', () => {
  test('a move is taken back and made again, with the selection of each side', () => {
    const { cv } = open([
      project('p1', scene([shapeItem('s'), textItem('t', { x: 600 })])),
    ])
    drag(cv, el(cv, 's'), [10, 10], [65, 45])
    expect(find('s')).toMatchObject({ x: 55, y: 35 })
    cv.select([])
    cv.el.focus()
    undo()
    expect(find('s')).toMatchObject({ x: 0, y: 0 })
    expect(selected(cv)).toEqual(['s'])
    redo()
    expect(find('s')).toMatchObject({ x: 55, y: 35 })
    // A second 撤销 past the first step has nothing more to take back.
    undo()
    undo()
    expect(find('s')).toMatchObject({ x: 0, y: 0 })
  })

  test('a new object goes away on 撤销 and comes back selected on 重做', () => {
    const { cv } = open([project('p1', scene([]))])
    cv.setTool('rect')
    pointer(cv.el, 'pointerdown', 100, 100)
    pointer(cv.el, 'pointerup', 100, 100)
    const made = items()[0]
    expect(made?.kind).toBe('shape')
    cv.el.focus()
    undo()
    expect(items()).toHaveLength(0)
    expect(selected(cv)).toEqual([])
    redo()
    expect(items().map((it) => it.id)).toEqual([made.id])
    expect(selected(cv)).toEqual([made.id])
  })

  test('重做 of a new frame leaves the view where the user had it', async () => {
    const { cv } = open([project('p1', scene([shapeItem('s')]))])
    cv.zoomTo(1, { animate: false })
    const at = cv.getCamera()
    cv.setTool('frame')
    pointer(cv.el, 'pointerdown', 300, 200)
    pointer(cv.el, 'pointerup', 300, 200)
    expect(items().some((it) => it.kind === 'frame')).toBe(true)
    cv.el.focus()
    undo()
    redo()
    expect(items().some((it) => it.kind === 'frame')).toBe(true)
    await new Promise((r) => setTimeout(r, 400))
    expect(cv.getCamera()).toEqual(at)
  })

  test('typing in a text is one step', () => {
    const { cv } = open([
      project('p1', scene([textItem('t', { text: '旧的' })])),
    ])
    el(cv, 't').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const body = cv.el.querySelector<HTMLElement>('[contenteditable]')
    if (!body) throw new Error('not typing')
    body.textContent = '新的'
    body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect((find('t') as TextItem).text).toBe('新的')
    undo()
    expect((find('t') as TextItem).text).toBe('旧的')
    expect(el(cv, 't').textContent).toBe('旧的')
  })

  test('undoing a move keeps what the drawing wrote meanwhile: a picture finished, a new set', () => {
    const start = scene([
      frameItem('g1'),
      picture('w', { frameId: 'g1', status: 'pending', img: undefined }),
      shapeItem('s', { x: 3000, y: 0 }),
    ])
    const { cv } = open([project('p1', start)])
    drag(cv, el(cv, 's'), [3010, 10], [3110, 110])
    // The drawing finishes w and starts a new set.
    editScene('p1', (s) =>
      updateImage(s, 'w', (it) => ({
        ...it,
        status: 'ready',
        img: { id: 'img-w', w: 800, h: 800 },
      }))
    )
    editScene('p1', (s) =>
      addFrame(s, { id: 'g2', title: 'new' }, [
        {
          id: 'n',
          status: 'pending',
          natural: { w: 800, h: 800 },
          label: 'n',
          meta: {},
        },
      ])
    )
    cv.el.focus()
    undo()
    const s = findProject('p1')?.scene
    expect(find('s')).toMatchObject({ x: 3000, y: 0 })
    expect(s && image(s, 'w')?.status).toBe('ready')
    expect(find('g2')?.kind).toBe('frame')
    expect(find('n')?.kind).toBe('image')
  })

  test('a field changed again since keeps its newer value, and a toast says so', () => {
    const { cv } = open([project('p1', scene([shapeItem('s')]))])
    drag(cv, el(cv, 's'), [10, 10], [110, 10])
    // Another tab moves it again.
    editScene('p1', (s) => ({
      ...s,
      items: s.items.map((it) => (it.id === 's' ? { ...it, x: 500 } : it)),
    }))
    cv.el.focus()
    undo()
    expect(find('s')).toMatchObject({ x: 500 })
    const toast = cv.el.querySelector('.bd-cv-toast')
    expect(toast?.textContent).toBe('Later changes kept')
    expect(toast?.classList.contains('is-on')).toBe(true)
  })

  test('the drawing’s own writes are no step: with none of the user’s, 撤销 does nothing', () => {
    const { cv } = open([
      project('p1', scene([frameItem('g1'), picture('a', { frameId: 'g1' })])),
    ])
    editScene('p1', (s) => addFrame(s, { id: 'g2', title: 'new' }, []))
    const before = findProject('p1')?.scene
    cv.el.focus()
    undo()
    expect(findProject('p1')?.scene).toBe(before)
  })

  test('a delete from the keyboard is a step too', () => {
    const { cv } = open([
      project('p1', scene([shapeItem('s'), textItem('t', { x: 600 })])),
    ])
    cv.select(['s', 't'])
    cv.el.focus()
    key('Delete')
    expect(items()).toHaveLength(0)
    undo()
    expect(items().map((it) => it.id)).toEqual(['s', 't'])
    expect(selected(cv)).toEqual(['s', 't'])
  })

  test('each project keeps its own steps', () => {
    const { cv, show } = open([
      project('p1', scene([shapeItem('s')])),
      project('p2', scene([shapeItem('s')])),
    ])
    drag(cv, el(cv, 's'), [10, 10], [110, 10])
    show('p2')
    cv.el.focus()
    undo()
    expect(find('s', 'p2')).toMatchObject({ x: 0 })
    expect(find('s', 'p1')).toMatchObject({ x: 100 })
    drag(cv, el(cv, 's'), [10, 10], [10, 210])
    show('p1')
    cv.el.focus()
    undo()
    expect(find('s', 'p1')).toMatchObject({ x: 0, y: 0 })
    expect(find('s', 'p2')).toMatchObject({ x: 0, y: 200 })
  })

  test('in 圈选 ⌘Z is for the strokes, not the canvas', () => {
    const { cv } = open([
      project('p1', scene([picture('a'), shapeItem('s', { x: 1000 })])),
    ])
    drag(cv, el(cv, 's'), [1010, 10], [1110, 10])
    cv.select(['a'])
    cv.setTool('mark')
    cv.el.focus()
    undo()
    expect(find('s')).toMatchObject({ x: 1100 })
  })

  test('only looking: no 撤销', () => {
    const { cv } = open([project('p1', scene([shapeItem('s')]))])
    drag(cv, el(cv, 's'), [10, 10], [110, 10])
    cv.setReadOnly(true)
    cv.el.focus()
    undo()
    expect(find('s')).toMatchObject({ x: 100 })
  })
})

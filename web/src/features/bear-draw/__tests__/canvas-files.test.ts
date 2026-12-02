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

import { createHalftones } from '../components/canvas/halftones'
import { connectCanvas } from '../components/canvas/use-canvas-view'
import { updateImage } from '../lib/canvas-model'
import type { Project, Scene } from '../types'
import {
  cleanUp,
  drag,
  elOf,
  picture,
  scene,
  showScene,
} from './canvas-fixture'

/*
 * A picture's file is read after the scene says it is finished. Until it
 * is, the picture keeps waiting (and its dots stay); once it is, the
 * picture comes in over its dots, and what depends on it follows: the
 * toolbar, the 圈选 panel, which file its size wants.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))

/** The dots, recorded: mounted, developed into the picture, destroyed. */
const log = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock('../lib/halftone', () => ({
  mountHalftone: (el: HTMLElement) => {
    const root = document.createElement('div')
    root.className = 'bd-ht'
    el.append(root)
    log.list.push('mounted')
    return {
      setStarted() {},
      setQueued() {},
      reveal: async () => {
        log.list.push('developed')
        root.remove()
      },
      destroy: () => {
        log.list.push('destroyed')
        root.remove()
      },
    }
  },
}))

/** The page's picture files: none in memory until loadImageUrl reads them. */
const files = new Map<string, string>()
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) =>
    files.get(`${id}:${variant}`) ?? null,
  loadImageUrl: async (id: string, variant: string) => {
    await new Promise((r) => setTimeout(r, 20))
    const url = `blob:${id}-${variant}`
    files.set(`${id}:${variant}`, url)
    return url
  },
}))

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  // Motion allowed: a picture comes in over its dots (reduced motion skips it).
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) => ({ matches: false, media: query }) as MediaQueryList
  )
  log.list = []
})
afterEach(() => {
  cleanUp()
  files.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const rest = (ms: number) => new Promise((r) => setTimeout(r, ms))
const WAIT = { timeout: 3000 }

const project = (s: Scene): Project => ({
  id: 'p1',
  title: 'Set',
  createdAt: 1,
  updatedAt: 100,
  cost: 0,
  messages: [],
  transcript: [],
  scene: s,
  // Small on screen: the small copy is all it wants.
  camera: { x: 0, y: 0, s: 0.5 },
})

const look = (root: ParentNode, id: string) => {
  const el = root.querySelector<HTMLElement>(`[data-cv-id="${id}"]`)
  return {
    dots: !!el?.querySelector('.bd-ht'),
    picture: el?.querySelector('img')?.getAttribute('src') ?? null,
  }
}

const finished = (s: Scene, id: string) =>
  updateImage(s, id, (it) => ({
    ...it,
    status: 'ready',
    img: { id: `img-${id}`, w: 800, h: 800 },
  }))

describe('a picture finished before its file is read', () => {
  test('keeps its dots until the file is read, then they develop into it', async () => {
    // Codex HALFTONE: the dots went at once and nothing developed.
    let p = project(
      scene([picture('a', { status: 'pending', img: undefined })])
    )
    const dots = createHalftones(() => p)
    let arrive: (url: string) => void = () => {}
    const v = showScene(p.scene, {
      files: new Map(),
      loadFile: () =>
        new Promise((r) => {
          arrive = r
        }),
      renderPending: (slot, it) => dots.mount(slot, it.id),
      revealer: (media, img, _old, it) => dots.reveal(it.id, img, media),
      onRendered: (_el, it, status) => dots.settle(it.id, status),
    })
    expect(look(v.cv.el, 'a')).toEqual({ dots: true, picture: null })
    p = project(finished(p.scene, 'a'))
    v.set(p.scene)
    dots.update(p)
    expect(look(v.cv.el, 'a')).toEqual({ dots: true, picture: null })
    arrive('blob:thumb-a')
    await vi.waitFor(() =>
      expect(look(v.cv.el, 'a')).toEqual({
        dots: false,
        picture: 'blob:thumb-a',
      })
    )
    expect(log.list).toEqual(['mounted', 'developed'])
    dots.destroyAll()
  })

  test('finished in another tab: this page keeps the dots until it has read the file', async () => {
    // Fable 5 (the live canvas destroyed the dots without developing them).
    const first = project(
      scene([
        picture('a', {
          status: 'pending',
          img: undefined,
          meta: { startedAt: Date.now() },
        }),
      ])
    )
    useBearDrawStore.setState({ uid: null, loaded: false, projects: [] })
    useBearDrawStore.getState().init(1, [first])
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      }
    )
    const root = document.createElement('div')
    document.body.append(root)
    const view = connectCanvas(root, {
      props: () => ({
        onEdit: vi.fn(),
        onMarked: vi.fn(),
        onUpload: vi.fn(),
        onExport: vi.fn(),
        project: findProject('p1') ?? first,
      }),
      t: () => ((k: string) => k) as unknown as TFunction,
      pickFiles: vi.fn(),
    })
    const stop = useBearDrawStore.subscribe(() => {
      const p = findProject('p1')
      if (p) view.link.show(p)
    })
    try {
      expect(look(view.cv.el, 'a')).toEqual({ dots: true, picture: null })
      // The other tab's change arrives merged; its file is not in memory here.
      useBearDrawStore
        .getState()
        .updateProject('p1', (p) => ({ ...p, scene: finished(p.scene, 'a') }))
      expect(look(view.cv.el, 'a')).toEqual({ dots: true, picture: null })
      await vi.waitFor(
        () =>
          expect(look(view.cv.el, 'a')).toEqual({
            dots: false,
            picture: 'blob:img-a-thumb',
          }),
        WAIT
      )
      expect(log.list).toEqual(['mounted', 'developed'])
    } finally {
      stop()
      view.destroy()
    }
  })
})

describe('what depends on a picture follows its file', () => {
  /** a's small copy in memory; b's read when `arrive` says. */
  function onlyA() {
    let arrive: (url: string) => void = () => {}
    const v = showScene(scene([picture('a'), picture('b', { x: 900 })]), {
      camera: { x: 0, y: 0, s: 0.2 },
      files: new Map([['img-a:thumb', 'blob:a-thumb']]),
      loadFile: () =>
        new Promise((r) => {
          arrive = r
        }),
    })
    return { ...v, arrive: (url: string) => arrive(url) }
  }

  test('the 圈选 panel names the picture once its file is read', async () => {
    // Codex ASYNC-MARK: the panel kept saying to pick a picture.
    const v = onlyA()
    v.cv.select('b')
    v.cv.setTool('mark')
    expect(v.cv.el.querySelector('.bd-cv-pn-sub')).toBeNull()
    v.arrive('blob:b-thumb')
    await vi.waitFor(() =>
      expect(v.cv.el.querySelector('.bd-cv-pn-sub')?.textContent).toBe('b')
    )
    expect(elOf(v.cv, 'b')?.dataset.status).toBe('ready')
  })

  test('the toolbar offers 对比 once another picture is read', async () => {
    // Codex ASYNC-TOOLBAR: the selected picture's toolbar missed 对比.
    const v = onlyA()
    v.cv.select('a')
    const compare = () =>
      !!v.cv.el.querySelector('.bd-cv-tb [data-act="compare"]')
    await rest(60)
    expect(compare()).toBe(false)
    v.arrive('blob:b-thumb')
    await vi.waitFor(() => expect(compare()).toBe(true))
  })
})

test('a picture resized bigger than its small copy shows its full file', async () => {
  // Codex RESIZE-FILE (the live canvas also kept the small copy).
  vi.stubGlobal('devicePixelRatio', 1)
  const v = showScene(
    scene([
      picture('a', {
        natural: { w: 1600, h: 1600 },
        sized: true,
        w: 160,
        h: 160,
      }),
    ]),
    {
      files: new Map([['img-a:thumb', 'blob:thumb']]),
      loadFile: async () => 'blob:full',
    }
  )
  const src = () => elOf(v.cv, 'a')?.querySelector('img')?.getAttribute('src')
  await vi.waitFor(() => expect(src()).toBe('blob:thumb'))
  // Past the canvas's first rest (170 ms), which picks files for the size then.
  await rest(300)
  expect(src()).toBe('blob:thumb')
  v.cv.select('a')
  const corner = v.cv.el.querySelector('[data-cv-handle="se"]')
  if (!corner) throw new Error('no handle')
  drag(v.cv, corner, [160, 160], [950, 950])
  await vi.waitFor(() => expect(src()).toBe('blob:full'), WAIT)
})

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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { PricingModel } from '@/features/pricing/types'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { DEFAULT_IMAGE_MODEL } from '../constants'
import { useBearDrawAlerts } from '../hooks/use-alerts'
import {
  saveNow,
  saveState,
  useBearDrawPersistence,
} from '../hooks/use-persistence'
import { images } from '../lib/canvas-model'
import { generateOnCanvas } from '../lib/image-generator'
import { setPicturesEnv } from '../lib/pictures'
import { editScene } from '../lib/project-edit'
import { rebase } from '../lib/project-merge'
import { saveProject } from '../lib/storage'
import type { ImageItem, Project } from '../types'
import { shapeItem } from './canvas-fixture'

/*
 * The 图像生成器 and a second tab (A, B), and money spent in both (I).
 * This tab runs the real persistence (use-persistence.ts); the other tab
 * is written straight into the fake store and announced on the fake
 * BroadcastChannel, as persistence-tabs does. The image API is a fake
 * fetch; nothing is sent anywhere.
 */

type Row = { project: Project; rev: number; uid: number }
const db = vi.hoisted(() => new Map<string, Row>())
const files = vi.hoisted(() => new Map<string, Blob>())
const copy = <T,>(x: T): T => structuredClone(x)

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { warning: vi.fn(), error: vi.fn() }),
}))
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }))
vi.mock('@/features/draw/lib/draw-key', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/draw-key')>()),
  getDrawKey: vi.fn(async () => 'sk-fixture'),
}))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  prepareImage: vi.fn(async (blob: Blob) => ({
    w: 1254,
    h: 1254,
    thumb: blob,
  })),
  primeImageUrls: vi.fn(),
  uploadCopy: vi.fn(async (blob: Blob) => blob),
}))
vi.mock('@/features/draw/lib/storage', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/storage')>()),
  putImage: vi.fn(async (_uid: number, id: string, blob: Blob) => {
    files.set(id, blob)
  }),
  getImageBlob: vi.fn(async (id: string) => files.get(id) ?? null),
  requestPersistence: vi.fn(),
  loadRooms: vi.fn(async () => []),
}))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getSelf: vi.fn(async () => ({ success: false })),
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
vi.mock('../lib/storage', async (original) => {
  const real = await original<typeof import('../lib/storage')>()
  const rows = (uid: number) =>
    [...db.values()].filter((r) => r.uid === uid).map(copy)
  return {
    ...real,
    loadProjectRecords: vi.fn(async (uid: number) => rows(uid)),
    loadProjects: vi.fn(async (uid: number) =>
      rows(uid).map((r) => real.settleProject(r.project))
    ),
    loadProjectRecord: vi.fn(async (id: string) => {
      const row = db.get(id)
      return row ? copy(row) : null
    }),
    // As the real one: only the stored form goes in.
    saveProject: vi.fn(
      async (uid: number, p: Project, expected: number | null) => {
        const row = db.get(p.id)
        const rev = real.nextRev(row, expected)
        if (rev == null) {
          return row
            ? { ok: false as const, stored: copy(row.project), rev: row.rev }
            : { ok: false as const, stored: null, rev: null }
        }
        db.set(p.id, { project: copy(real.storedForm(p)), rev, uid })
        return { ok: true as const, rev }
      }
    ),
  }
})

class FakeChannel {
  static all: FakeChannel[] = []
  posted: unknown[] = []
  private fns: ((e: MessageEvent) => void)[] = []
  constructor(public name: string) {
    FakeChannel.all.push(this)
  }
  addEventListener(_type: string, fn: (e: MessageEvent) => void) {
    this.fns.push(fn)
  }
  postMessage(data: unknown) {
    this.posted.push(data)
  }
  close() {}
  /** A message from another tab. */
  deliver(data: unknown) {
    for (const fn of this.fns) fn({ data } as MessageEvent)
  }
}
vi.stubGlobal('BroadcastChannel', FakeChannel)
const channel = () => FakeChannel.all[0]

const SUNBURST = DEFAULT_IMAGE_MODEL
const price: PricingModel = {
  id: 1,
  model_name: SUNBURST,
  quota_type: 0,
  model_ratio: 37.5,
  completion_ratio: 2,
  enable_groups: ['default'],
  billing_mode: 'tiered_expr',
  billing_expr: 'tier("standard", p * 5 + img * 8 + c * 30)',
}
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/** The image API: answers when `release` is called, or fails the abort. */
let aborted = 0
let release: (status?: number) => void = () => {}
const fetchMock = vi.fn(
  (_url: string, init: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      init.signal?.addEventListener('abort', () => {
        aborted++
        reject(new DOMException('aborted', 'AbortError'))
      })
      release = (status = 200) =>
        resolve(
          status === 200
            ? Response.json({
                data: [{ b64_json: PNG }],
                usage: { input_tokens: 300, output_tokens: 1000 },
              })
            : Response.json(
                { error: { message: 'Too many requests' } },
                { status }
              )
        )
    })
)

const blank = (over: Partial<Project> = {}): Project => ({
  id: 'p1',
  title: 'start',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: { v: 2, background: null, items: [] },
  ...over,
})

const waitingPicture = (): ImageItem => ({
  kind: 'image',
  id: 'g-old',
  x: 0,
  y: 0,
  w: 1200,
  h: 1200,
  status: 'pending',
  natural: { w: 1024, h: 1024 },
  label: 'a red bicycle',
  meta: {
    generator: true,
    prompt: 'a red bicycle',
    model: SUNBURST,
    startedAt: 1,
    sent: {
      model: SUNBURST,
      prompt: 'a red bicycle',
      ratio: 'auto',
      pictures: 0,
    },
  },
})

const shown = () => findProject('p1') as Project
const generatorPictures = () =>
  images(shown().scene).filter((n) => n.meta.generator)
const statuses = (p: Project) => images(p.scene).map((n) => n.status)
const stored = () => (db.get('p1') as Row).project

async function openPage() {
  const hook = renderHook(() => useBearDrawPersistence(1))
  await waitFor(() => expect(hook.result.current).toBe('ready'))
  return hook
}

/** The other tab stores `p` over what is stored now; returns its version. */
function otherTabStores(p: Project) {
  const rev = (db.get('p1')?.rev ?? 0) + 1
  db.set('p1', { project: copy(p), rev, uid: 1 })
  return rev
}

const draw = () =>
  generateOnCanvas({
    projectId: 'p1',
    text: 'a red bicycle',
    ratio: 'auto',
    model: SUNBURST,
    refs: [],
    at: { x: 500, y: 300 },
  })

/** The request's outcome, or 'still running' when it has none yet. */
const soon = (run: Promise<{ status: string }>) =>
  Promise.race([
    run.then((r) => r.status),
    new Promise<string>((r) => setTimeout(() => r('still running'), 300)),
  ])

beforeEach(() => {
  db.clear()
  files.clear()
  aborted = 0
  fetchMock.mockClear()
  for (const c of FakeChannel.all) c.posted = []
  vi.stubGlobal('fetch', fetchMock)
  setPicturesEnv({
    uid: 1,
    imageModels: [SUNBURST],
    prices: new Map([[SUNBURST, price]]),
    groupRatio: 1,
  })
  useBearDrawStore.setState({
    uid: null,
    loaded: false,
    projects: [],
    live: {},
    drawing: {},
  })
})

afterEach(() => {
  release()
  useBearDrawStore.setState({ projects: [], live: {}, drawing: {} })
})

describe('another tab saves while the 图像生成器 draws here (A)', () => {
  // fable--break-generator-tabs, first test
  test('its rename does not cancel the request; it comes in once the picture is drawn', async () => {
    db.set('p1', { project: blank(), rev: 1, uid: 1 })
    await openPage()
    const run = draw()
    // This tab saves; what it stores has no waiting picture (B).
    await waitFor(() => expect(db.get('p1')?.rev).toBe(2), { timeout: 4000 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(generatorPictures().map((n) => n.status)).toEqual(['pending'])
    expect(statuses(stored())).toEqual([])
    // and it told the other tabs it is busy with the project
    expect(channel().posted.at(-1)).toMatchObject({ id: 'p1', busy: true })

    const rev = otherTabStores({ ...stored(), title: 'B name', updatedAt: 9 })
    act(() => channel().deliver({ id: 'p1', rev, uid: 1, busy: false }))
    expect(
      `request=${await soon(run)} aborted=${aborted} waiting=${generatorPictures().length}`
    ).toBe('request=still running aborted=0 waiting=1')
    expect(shown().title).toBe('start')

    release()
    expect((await run).status).toBe('done')
    await waitFor(() => expect(shown().title).toBe('B name'), { timeout: 4000 })
    expect(generatorPictures().map((n) => n.status)).toEqual(['ready'])
    await waitFor(() => expect(statuses(stored())).toEqual(['ready']), {
      timeout: 4000,
    })
    expect(stored().title).toBe('B name')
    expect(channel().posted.at(-1)).toMatchObject({ id: 'p1', busy: false })
  })

  // opus--break-generator-other-tab
  test('an idle tab’s rename announced meanwhile: the waiting picture stays and its request runs', async () => {
    db.set('p1', { project: blank(), rev: 1, uid: 1 })
    await openPage()
    let result: unknown = 'running'
    void draw().then((r) => (result = r))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    act(() => saveNow('p1'))
    await waitFor(() => expect(db.get('p1')?.rev).toBe(2))

    const row = db.get('p1') as Row
    db.set('p1', {
      ...row,
      project: { ...copy(row.project), title: 'B' },
      rev: 3,
    })
    act(() => channel().deliver({ id: 'p1', rev: 3, uid: 1, busy: false }))
    await new Promise((r) => setTimeout(r, 50))
    expect(
      `waiting=${generatorPictures().length} aborted=${aborted} result=${JSON.stringify(result)}`
    ).toBe('waiting=1 aborted=0 result="running"')

    release()
    await waitFor(() => expect(result).toMatchObject({ status: 'done' }))
    await waitFor(() => expect(shown().title).toBe('B'), { timeout: 4000 })
  })

  // neon--break-generator-tab-sync
  test('a shape it adds meanwhile: the picture is drawn, and both are kept', async () => {
    db.set('p1', { project: blank(), rev: 1, uid: 1 })
    await openPage()
    const run = draw()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    act(() => saveNow('p1'))
    await waitFor(() => expect(db.get('p1')?.rev).toBe(2))

    const theirs = copy(stored())
    theirs.scene = {
      ...theirs.scene,
      items: [...theirs.scene.items, shapeItem('s-tab2', { x: 10, y: 10 })],
    }
    db.set('p1', { project: theirs, rev: 3, uid: 1 })
    act(() => channel().deliver({ id: 'p1', rev: 3, uid: 1, busy: false }))
    await new Promise((r) => setTimeout(r, 50))
    expect(aborted).toBe(0)

    release()
    const result = await run
    expect(
      `generator-tab-sync actual=status:${result.status},aborted:${aborted > 0},genPics:${generatorPictures().length}`
    ).toBe('generator-tab-sync actual=status:done,aborted:false,genPics:1')
    await waitFor(
      () =>
        expect(
          shown()
            .scene.items.map((it) => it.kind)
            .sort()
        ).toEqual(['image', 'shape']),
      { timeout: 4000 }
    )
  })

  test('the picture fails: the other tab’s change still comes in', async () => {
    db.set('p1', { project: blank(), rev: 1, uid: 1 })
    await openPage()
    const run = draw()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const rev = otherTabStores({ ...stored(), title: 'B name', updatedAt: 9 })
    act(() => channel().deliver({ id: 'p1', rev, uid: 1, busy: false }))
    await new Promise((r) => setTimeout(r, 50))
    expect(shown().title).toBe('start')

    release(429)
    expect((await run).status).toBe('failed')
    await waitFor(() => expect(shown().title).toBe('B name'), { timeout: 4000 })
    expect(generatorPictures()).toEqual([])
  })

  test('closing the page while it draws asks first, as while the chat draws', async () => {
    db.set('p1', { project: blank(), rev: 1, uid: 1 })
    await openPage()
    renderHook(() => useBearDrawAlerts(null))
    const leave = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    // nothing waits to be saved, nothing draws
    expect(leave()).toBe(false)
    const run = draw()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    // saved: only the drawing is left
    await waitFor(() => expect(saveState('p1')).toBe('saved'), {
      timeout: 4000,
    })
    expect(db.get('p1')?.rev).toBe(2)
    expect(leave()).toBe(true)
    release()
    await run
    await waitFor(() => expect(statuses(stored())).toEqual(['ready']), {
      timeout: 4000,
    })
    await waitFor(() => expect(saveState('p1')).toBe('saved'))
    expect(leave()).toBe(false)
  })
})

describe('a waiting picture of the 图像生成器 lives in its tab only (B)', () => {
  // fable--break-generator-tabs, second test
  test('one left by a closed page does not come back after a merge, and is not written back', async () => {
    db.set('p1', {
      project: blank({
        scene: { v: 2, background: null, items: [waitingPicture()] },
      }),
      rev: 1,
      uid: 1,
    })
    await openPage()
    expect(generatorPictures()).toEqual([])

    // Another tab (same load) renames; nothing announced yet.
    otherTabStores({ ...stored(), title: 'A name', updatedAt: 9 })
    // This tab changes the canvas background: saved by a merge.
    act(() => editScene('p1', (s) => ({ ...s, background: '#ffffff' })))
    await waitFor(() => expect(db.get('p1')?.rev).toBe(3), { timeout: 4000 })
    await waitFor(() => expect(shown().title).toBe('A name'))

    const left = generatorPictures().map((n) => `${n.id}:${n.status}`)
    expect(
      `shown=${JSON.stringify(left)} fetches=${fetchMock.mock.calls.length}`
    ).toBe('shown=[] fetches=0')
    expect(statuses(stored())).toEqual([])
    expect(stored().scene.background).toBe('#ffffff')
  })

  test('a merge while it waits keeps it shown and its request running; it is stored once drawn', async () => {
    db.set('p1', { project: blank(), rev: 1, uid: 1 })
    await openPage()
    const run = draw()
    await waitFor(() => expect(db.get('p1')?.rev).toBe(2), { timeout: 4000 })
    // the other tab stores a rename, not announced: the next save merges
    otherTabStores({ ...stored(), title: 'B name', updatedAt: 9 })
    act(() => editScene('p1', (s) => ({ ...s, background: '#ffffff' })))
    await waitFor(() => expect(db.get('p1')?.rev).toBe(4), { timeout: 4000 })
    await waitFor(() => expect(shown().title).toBe('B name'))
    expect(statuses(stored())).toEqual([])
    expect(
      `waiting=${generatorPictures().map((n) => n.status)} aborted=${aborted} request=${await soon(run)}`
    ).toBe('waiting=pending aborted=0 request=still running')

    release()
    expect((await run).status).toBe('done')
    await waitFor(() => expect(statuses(stored())).toEqual(['ready']), {
      timeout: 4000,
    })
    expect(stored()).toMatchObject({ title: 'B name' })
    expect(stored().scene.background).toBe('#ffffff')
  })
})

describe('money spent in two tabs (I)', () => {
  // neon--break-two-tab-rebase-cost
  test('a picture paid here while a merged save is written: both tabs’ spending is kept', async () => {
    const unit = rebase(
      blank({ cost: 0 }),
      blank({ cost: 0.02 }),
      blank({ cost: 0.03 })
    )
    db.set('p1', { project: blank(), rev: 1, uid: 1 })
    await openPage()

    // The other tab already stored a picture costing $0.03 at rev 2.
    db.set('p1', {
      project: blank({ cost: 0.03, title: 'tab2' }),
      rev: 2,
      uid: 1,
    })
    const origImpl = vi.mocked(saveProject).getMockImplementation()
    if (!origImpl) throw new Error('no saveProject')
    let releaseMergedWrite: () => void = () => {}
    let mergedWriteStarted = false
    let calls = 0
    vi.mocked(saveProject).mockImplementation(async (uid, p, expected) => {
      calls++
      if (calls === 2) {
        await new Promise<void>((resolve) => {
          mergedWriteStarted = true
          releaseMergedWrite = resolve
        })
      }
      return origImpl(uid, p, expected)
    })

    act(() =>
      useBearDrawStore.getState().updateProject('p1', (p) => ({
        ...p,
        scene: { ...p.scene, background: '#fafafa' },
      }))
    )
    act(() => saveNow('p1'))
    await waitFor(() => expect(mergedWriteStarted).toBe(true))

    // While the merged write (cost 0.03) is on its way, this tab pays $0.02.
    act(() =>
      useBearDrawStore.getState().updateProject('p1', (p) => ({
        ...p,
        cost: p.cost + 0.02,
      }))
    )
    releaseMergedWrite()
    await new Promise((r) => setTimeout(r, 50))
    act(() => saveNow('p1'))
    await waitFor(() => expect(db.get('p1')?.rev).toBe(4))
    vi.mocked(saveProject).mockImplementation(origImpl)

    const storedCost = Number(stored().cost.toFixed(4))
    expect(
      `two-tab-rebase-cost actual=rebase:${unit.cost},stored:${storedCost}`
    ).toBe('two-tab-rebase-cost actual=rebase:0.05,stored:0.05')
    expect(shown().cost).toBeCloseTo(0.05, 9)
  })
})

describe('what the second review found (Codex, 12-02)', () => {
  test('both tabs renamed the project: the picture drawn here and its cost stay', async () => {
    db.set('p1', { project: blank(), rev: 1, uid: 1 })
    await openPage()
    const run = draw()
    await waitFor(() => expect(db.get('p1')?.rev).toBe(2), { timeout: 4000 })
    act(() =>
      useBearDrawStore
        .getState()
        .updateProject('p1', (p) => ({ ...p, title: 'A' }))
    )
    const rev = otherTabStores({ ...stored(), title: 'B' })
    act(() => channel().deliver({ id: 'p1', rev, uid: 1, busy: false }))
    release()
    expect((await run).status).toBe('done')
    await waitFor(() => expect(saveState('p1')).toBe('saved'), {
      timeout: 4000,
    })
    await waitFor(() => expect(shown().title).toBe('B'), { timeout: 4000 })
    expect({ pictures: statuses(stored()), cost: stored().cost }).toEqual({
      pictures: ['ready'],
      cost: 0.0315,
    })
  })
})

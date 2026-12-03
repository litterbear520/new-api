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
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { getImageBlob, putImage } from '@/features/draw/lib/storage'
import type { DrawRoom } from '@/features/draw/types'
import { useBearDrawStore } from '@/stores/bear-draw-store'
import { useDrawStore } from '@/stores/draw-store'

import { assetKey } from '../lib/assets/derive'
import { takeIn, takeOut } from '../lib/assets/files'
import { createKit, newKit, saveKit } from '../lib/assets/kits'
import {
  adoptFiles,
  adoptRefs,
  picturesOf,
  placeAt,
  startFromKit,
} from '../lib/assets/start'
import type { LibraryFile } from '../lib/assets/types'
import { addFrame, type NewImage } from '../lib/canvas-model'
import { ORPHAN_AGE, sweepImages } from '../lib/orphan-images'
import { mergeOverStored } from '../lib/project-merge'
import {
  allProjectRecords,
  loadProjectRecord,
  saveProject,
} from '../lib/storage'
import type { ImageRef, Project } from '../types'
import { fakeIdb } from './fake-idb'
import * as liveDelete from './head-assets.fixture'
import * as liveSweep from './head-orphan-images.fixture'
import * as liveStorage from './head-storage.fixture'

/*
 * 我的素材 next to the live build's code (my-ui 51018659e: an older tab,
 * or the page rolled back): its sweep, its project delete and the classic
 * page's conversation delete never take a library file's picture, and it
 * reads a project made from a kit (batch ⑥ design, the table of tests on
 * data shapes the live build stores).
 */

vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  // Decoding needs a real browser; the size is what matters here.
  prepareImage: vi.fn(async () => ({
    w: 640,
    h: 480,
    thumb: new Blob(['small'], { type: 'image/webp' }),
    clear: false,
  })),
}))

const idb = fakeIdb()
vi.stubGlobal('indexedDB', idb.indexedDB)

const UID = 7
const ASSETS = 'xiaoxiong-assets'
const DRAW = 'xiaoxiong-draw'
const DAY_AGO = () => Date.now() - ORPHAN_AGE - 60_000

beforeEach(() => {
  idb.clear()
  localStorage.clear()
  sessionStorage.clear()
  useBearDrawStore.setState({
    uid: UID,
    projects: [],
    draft: null,
    brandKit: null,
  })
  useDrawStore.getState().reset()
})

const png = (text: string) => new Blob([text], { type: 'image/png' })
const upload = async (name: string) =>
  (await takeIn(UID, { origin: 'upload', blob: png(name), name })).file
const stored = async (id: string) => (await getImageBlob(id, 'full')) != null
const libraryIds = () => idb.rows(ASSETS, 'files').map((r) => r.id as string)
/** Every library picture still stored, and its record. */
async function libraryWhole(files: LibraryFile[]) {
  for (const f of files) {
    expect(await stored(f.id)).toBe(true)
    expect(libraryIds()).toContain(f.id)
  }
}
const ageAll = () => {
  for (const r of idb.rows(DRAW, 'images')) {
    idb.patch(DRAW, 'images', r.id as string, { at: DAY_AGO() })
  }
}

const canvasPicture = (img: ImageRef, label: string): NewImage => ({
  id: `n-${img.id}`,
  status: 'ready',
  img,
  natural: { w: img.w, h: img.h },
  label,
  meta: { upload: true },
})

function blank(id: string): Project {
  return {
    id,
    title: id,
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: { v: 2, background: null, items: [] },
  }
}

/** A project made by 使用此素材创建项目 from a product kit holding `files`. */
async function fromKit(files: LibraryFile[]): Promise<Project> {
  const kit = newKit('product', `k${Math.random()}`, 1)
  await createKit(UID, kit)
  const [first, ...rest] = kit.groups
  const saved = await saveKit(
    UID,
    {
      ...kit,
      name: '小熊杯',
      description: '保温杯',
      groups: [{ ...first, files: files.map((f) => f.id) }, ...rest],
    },
    1
  )
  if (!saved.ok) throw new Error(saved.why)
  const p = await startFromKit(UID, kit.id)
  if (!p) throw new Error('no project')
  return p
}

/** A file put on the canvas from 我的素材, as the canvas puts it. */
async function placed(p: Project, f: LibraryFile): Promise<Project> {
  const adopted = await adoptFiles(UID, [f], p.id)
  const scene = placeAt(p.scene, picturesOf(adopted), { x: 0, y: 0 }, 384)
  return { ...p, scene }
}

/**
 * A file as a reference of a message the planner drew from: picked with
 * 从我的素材添加 in a project, or with 直接画一张's 我的素材 (the same copy).
 */
async function referenced(p: Project, f: LibraryFile): Promise<Project> {
  const [{ img }] = await adoptFiles(UID, [f], p.id)
  return withMessage(p, img)
}

/** The planner's message with `img` as its reference and its picture's input. */
function withMessage(p: Project, img: ImageRef): Project {
  const n = p.messages.length
  return {
    ...p,
    messages: [
      ...p.messages,
      {
        id: `u${n}`,
        role: 'user',
        at: 1,
        mode: 'agent',
        text: '照这个画',
        refs: [img],
      },
      {
        id: `a${n}`,
        role: 'agent',
        mode: 'agent',
        status: 'done',
        startedAt: 1,
        cost: 0,
        parts: [
          {
            id: `pg${n}`,
            type: 'progress',
            groupId: 'g',
            items: [
              {
                id: `it${n}`,
                nodeId: `nd${n}`,
                label: 'x',
                model: 'm',
                prompt: 'p',
                status: 'failed',
                job: {
                  model: 'm',
                  prompt: 'p',
                  transparent: false,
                  inputs: [img.id],
                  ratio: 'auto',
                },
              },
            ],
          },
        ],
      },
    ],
    transcript: [
      ...p.transcript,
      { role: 'user', content: '照这个画', images: [img.id] },
    ],
  }
}

async function keep(p: Project): Promise<Project> {
  const prev = await loadProjectRecord(p.id)
  const saved = await saveProject(UID, p, prev ? prev.rev : null)
  if (!saved.ok) throw new Error('not saved')
  return p
}

describe('the live build’s sweep', () => {
  test('it keeps a library file’s picture by its key; without the key it would delete it', async () => {
    const file = await upload('logo')
    await putImage(UID, 'u-orphan', png('nobody'))
    ageAll()

    expect(await liveSweep.sweepImages(UID)).toEqual(['u-orphan'])
    await libraryWhole([file])

    // What keeps it there is the key: this build also goes by its list.
    localStorage.removeItem(assetKey(UID, file.id))
    expect(await sweepImages(UID)).toEqual([])
    await libraryWhole([file])
    expect(await liveSweep.sweepImages(UID)).toEqual([file.id])
    expect(await stored(file.id)).toBe(false)
  })

  test('copies a project no longer uses go a day later, as uploads do', async () => {
    const file = await upload('logo')
    const copy = await takeOut(UID, file, 'p-gone')
    ageAll()
    expect(await sweepImages(UID)).toEqual([copy.id])
    await libraryWhole([file])
  })
})

describe('this build’s sweep', () => {
  test('when it cannot read the library’s list, it deletes nothing', async () => {
    const file = await upload('logo')
    await putImage(UID, 'u-orphan', png('nobody'))
    localStorage.removeItem(assetKey(UID, file.id))
    ageAll()
    idb.failNextRead(ASSETS, 'files')
    await expect(sweepImages(UID)).rejects.toThrow()
    expect(await stored(file.id)).toBe(true)
    expect(await stored('u-orphan')).toBe(true)
  })
})

describe('the live build deletes a project made with 我的素材', () => {
  test('made from a kit, given a file on the canvas and one as a reference: the library stays whole', async () => {
    const files = [await upload('a'), await upload('b'), await upload('c')]
    let p = await fromKit(files.slice(0, 2))
    p = await placed(p, files[2])
    p = await referenced(p, files[0])
    await keep(p)
    useBearDrawStore.setState({ projects: [p] })

    await liveDelete.deleteProject(p.id)

    const copies = idb
      .rows(DRAW, 'images')
      .filter((r) => (r.id as string).startsWith('ac'))
    expect(copies).toEqual([])
    await libraryWhole(files)
  })

  test('a canvas picture taken into the library stays there after its project goes', async () => {
    await putImage(UID, 'i-drawn', png('drawn'))
    let p = blank('p2')
    p = {
      ...p,
      scene: addFrame(p.scene, { id: 'f', title: 't' }, [
        canvasPicture({ id: 'i-drawn', w: 10, h: 10 }, '主图'),
      ]),
    }
    await keep(p)
    useBearDrawStore.setState({ projects: [p] })
    const { file } = await takeIn(UID, {
      origin: 'picture',
      img: { id: 'i-drawn', w: 10, h: 10 },
      name: '主图',
    })

    await liveDelete.deleteProject('p2')

    expect(await stored('i-drawn')).toBe(false)
    await libraryWhole([file])
  })
})

describe('the classic page deletes a conversation (live build)', () => {
  test('a picture of it taken into the library stays there', async () => {
    await putImage(UID, 'k-room', png('room'))
    const room: DrawRoom = {
      id: 'r1',
      title: 'r',
      model: 'm',
      t: 1,
      msgs: [
        {
          id: 'm1',
          role: 'user',
          text: 'hi',
          imgs: [{ id: 'k-room', w: 10, h: 10, kind: 'ref' }],
          ratio: 'auto',
          clear: false,
        },
      ],
    }
    useDrawStore.setState({ uid: UID, rooms: [] })
    const { file } = await takeIn(UID, {
      origin: 'picture',
      img: { id: 'k-room', w: 10, h: 10 },
      name: 'room',
    })

    await liveDelete.removeStoredRoom(room)

    expect(await stored('k-room')).toBe(false)
    await libraryWhole([file])
  })
})

/** A tiny seeded random generator (mulberry32). */
function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

describe('no project ever mentions a library id', () => {
  test.each([1, 2, 3, 4, 5])(
    'random uses of the library (seed %i)',
    async (seed) => {
      const rand = rng(seed)
      const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)]
      const files: LibraryFile[] = []
      for (let i = 0; i < 4; i++) files.push(await upload(`f${i}`))
      const projects = new Map<string, Project>()
      for (let step = 0; step < 12; step++) {
        const op = pick(['start', 'place', 'reference', 'composer'] as const)
        const target = pick([...projects.values()])
        let p: Project
        if (op === 'start' || !target) {
          p = await fromKit(files.filter(() => rand() < 0.6))
        } else if (op === 'place') {
          p = await placed(target, pick(files))
        } else if (op === 'reference') {
          p = await referenced(target, pick(files))
        } else {
          // The home page's composer holds the library id until it is
          // sent; sending copies it into the new project.
          const f = pick(files)
          const held = { id: f.id, w: f.w, h: f.h, library: true as const }
          const { refs } = await adoptRefs(UID, [held], `p${step}`)
          p = withMessage(blank(`p${step}`), refs[0])
        }
        projects.set(p.id, await keep(p))
        const text = JSON.stringify(await allProjectRecords())
        for (const id of libraryIds()) expect(text).not.toContain(id)
      }
    }
  )
})

describe('the two databases older builds open stay at version 1', () => {
  test('after this build stored projects, pictures and library files', async () => {
    const file = await upload('a')
    await keep(await fromKit([file]))
    for (const name of ['xiaoxiong-design', 'xiaoxiong-draw']) {
      const opened = await new Promise<boolean>((resolve) => {
        const req = indexedDB.open(name, 1)
        req.addEventListener('success', () => resolve(true))
        req.addEventListener('error', () => resolve(false))
      })
      expect(opened).toBe(true)
    }
  })
})

describe('the live build opens a project made from a kit', () => {
  test('it shows the frame and its pictures, and keeps the kit note through its own save', async () => {
    const files = [await upload('a'), await upload('b')]
    const p = await keep(await fromKit(files))

    const live = await liveStorage.loadProjectRecord(p.id)
    const shown = live?.project as unknown as {
      groups: { title: string; children: string[] }[]
      nodes: { id: string; img?: ImageRef }[]
    }
    expect(shown.groups.map((g) => g.title)).toEqual(['小熊杯'])
    expect(shown.nodes.map((n) => n.img?.id)).toEqual(
      p.scene.items.flatMap((it) => (it.kind === 'image' ? [it.img?.id] : []))
    )

    const renamed = { ...live?.project, title: '改名' } as unknown as Project
    expect(await liveStorage.saveProject(UID, renamed, live?.rev ?? 0)).toEqual(
      { ok: true, rev: 2 }
    )
    const back = await loadProjectRecord(p.id)
    expect(back?.project.title).toBe('改名')
    expect(back?.project.assetNote).toEqual(p.assetNote)
  })

  test('two tabs’ changes merged keep the kit note', async () => {
    const files = [await upload('a')]
    const base = await fromKit(files)
    const mine = { ...base, title: '我的' }
    const stored = await placed(base, files[0])
    const { project } = mergeOverStored(base, mine, stored)
    expect(project.title).toBe('我的')
    expect(project.assetNote).toEqual(base.assetNote)
  })
})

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

import {
  deleteImages,
  getImageBlob,
  putImage,
} from '@/features/draw/lib/storage'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { buildSystemPrompt } from '../lib/agent/prompt'
import {
  publishBrand,
  readNotes,
  reconcile,
  setActiveBrand,
} from '../lib/assets/brand-sync'
import { brandOutOfStep, watchBrand } from '../lib/assets/brand-watch'
import { loadFiles, takeIn } from '../lib/assets/files'
import {
  createKit,
  loadKit,
  loadKits,
  newKit,
  saveKit,
} from '../lib/assets/kits'
import type { Kit } from '../lib/assets/types'
import { ORPHAN_AGE, sweepImages } from '../lib/orphan-images'
import { allProjectRecords, saveProject } from '../lib/storage'
import type { BrandKit, Project } from '../types'
import { fakeIdb } from './fake-idb'
import * as live from './head-assets.fixture'

/*
 * The brand kit as 我的素材 holds it (step 3 of batch ⑥): kits written by
 * the live build (my-ui 51018659e) become brand kits, what an older build
 * changes later comes in, and what this build writes the older one reads.
 */

const idb = fakeIdb()
vi.stubGlobal('indexedDB', idb.indexedDB)

const UID = 7
const ASSETS = 'xiaoxiong-assets'
const KEY = `bear-draw.brand.${UID}`

beforeEach(async () => {
  idb.clear()
  localStorage.clear()
  useBearDrawStore.setState({ uid: UID, projects: [], brandKit: null })
  await putImage(UID, 'u-logo', new Blob(['logo'], { type: 'image/png' }))
})

const LOGO = { id: 'u-logo', w: 200, h: 100, clear: true }
/** The three shapes the live build's brand dialog has stored. */
const SHAPES: Record<string, BrandKit> = {
  'every field and a logo': {
    name: '北屿',
    colors: ['#1F3A5F', '#E9E2D6'],
    fonts: '优雅衬线',
    tone: '安静',
    points: ['12 小时保温', '一键开盖'],
    logo: LOGO,
    notes: '别用红色',
  },
  'no logo': {
    name: '北屿',
    colors: ['#1F3A5F'],
    fonts: '',
    tone: '',
    points: [],
    logo: null,
    notes: '只做白底',
  },
}
/** From before selling points and notes were kept. */
const OLDER = {
  name: '北屿',
  colors: ['#1F3A5F'],
  fonts: '现代无衬线',
  tone: '活泼',
  logo: null,
} as unknown as BrandKit

const kits = async () => (await loadKits(UID)).map((r) => r.kit)
const only = async (): Promise<Kit> => {
  const all = await kits()
  expect(all).toHaveLength(1)
  return all[0]
}
const group = (kit: Kit, role: string) =>
  kit.groups.find((g) => g.role === role)?.files ?? []
const libraryState = () => ({
  kits: idb.rows(ASSETS, 'kits'),
  files: idb.rows(ASSETS, 'files'),
  keys: Object.keys(localStorage).sort(),
  pictures: idb.rows('xiaoxiong-draw', 'images').map((r) => r.id),
})

describe('a brand kit the live build stored becomes one of 我的素材', () => {
  test.each([
    ...Object.entries(SHAPES),
    ['older, without points or notes', OLDER],
  ])('%s', async (_, legacy) => {
    live.setBrandKit(UID, legacy)
    const before = localStorage.getItem(KEY)
    await reconcile(UID)

    const kit = await only()
    expect(kit).toMatchObject({
      id: `legacy.${UID}`,
      kind: 'brand',
      name: '北屿',
      brand: { colors: legacy.colors, fonts: legacy.fonts },
    })
    const said = [
      legacy.tone && `Tone: ${legacy.tone}`,
      legacy.points?.length && `Selling points: ${legacy.points.join('；')}`,
      legacy.notes,
    ].filter(Boolean)
    expect(kit.description).toBe(said.join('\n'))
    const logo = group(kit, 'logo')
    if (legacy.logo) {
      const files = await loadFiles(UID)
      expect(files).toMatchObject([
        { id: logo[0], from: 'u-logo', w: 200, h: 100, clear: true },
      ])
      expect(await (await getImageBlob(logo[0], 'full'))?.text()).toBe('logo')
    } else expect(logo).toEqual([])
    expect(readNotes(UID)?.activeBrand).toBe(kit.id)
    // The live build reads exactly what it wrote.
    expect(localStorage.getItem(KEY)).toBe(before)
    expect(brandOutOfStep(UID)).toBe(false)

    const once = libraryState()
    await reconcile(UID)
    expect(libraryState()).toEqual(once)
  })

  test('nothing stored: nothing is made, and the check is done', async () => {
    await reconcile(UID)
    expect(await kits()).toEqual([])
    expect(brandOutOfStep(UID)).toBe(false)
  })

  test('two tabs converting at once make one kit and keep one logo file', async () => {
    live.setBrandKit(UID, SHAPES['every field and a logo'])
    vi.resetModules()
    const other = await import('../lib/assets/brand-sync')
    // Both look for a logo file taken in before and find none, both take
    // one in, then both store the kit.
    const releaseFiles = idb.hold(ASSETS, 'files')
    const releaseKits = idb.hold(ASSETS, 'kits')
    const both = Promise.all([reconcile(UID), other.reconcile(UID)])
    await vi.waitFor(() => expect(idb.queued(ASSETS)).toBe(2))
    releaseFiles()
    await vi.waitFor(() => expect(idb.rows(ASSETS, 'files')).toHaveLength(2))
    releaseKits()
    await both

    const kit = await only()
    const files = idb.rows(ASSETS, 'files')
    expect(files.map((f) => f.id)).toEqual(group(kit, 'logo'))
    const keys = Object.keys(localStorage).filter((k) =>
      k.startsWith('bear-draw.asset.')
    )
    expect(keys).toEqual([`bear-draw.asset.${UID}.${files[0].id}`])
    const library = idb
      .rows('xiaoxiong-draw', 'images')
      .filter((r) => (r.id as string).startsWith('lf'))
    expect(library.map((r) => r.id)).toEqual([files[0].id])
  })
})

/** The brand kit active and published, as the page leaves it after an edit. */
async function converted(): Promise<Kit> {
  live.setBrandKit(UID, SHAPES['every field and a logo'])
  await reconcile(UID)
  return only()
}

/** The converted kit given `description` here and written out for the planner. */
async function describedHere(description: string): Promise<Kit> {
  const kit = await converted()
  const record = await loadKit(UID, kit.id)
  const saved = await saveKit(UID, { ...kit, description }, record?.rev ?? 0)
  if (!saved.ok) throw new Error(saved.why)
  await publishBrand(UID)
  return saved.kit
}

/** The live build's brand dialog, opened on what it reads, changed and saved. */
function savedThere(change: (draft: live.BrandKitDraft) => void) {
  const draft = live.draftFromKit(live.initBrandKit(UID))
  change(draft)
  live.setBrandKit(UID, live.kitFromDraft(draft))
}

/** A library file of picture `id` (stored first), as a logo is taken in. */
async function logoFile(id: string) {
  await putImage(UID, id, new Blob([id], { type: 'image/png' }))
  const img = { id, w: 10, h: 10 }
  return (await takeIn(UID, { origin: 'picture', img, name: id })).file
}

/** A stored brand kit named `name`, with `logos` in its Logo group. */
async function brandKit(id: string, name: string, logos: string[] = []) {
  const kit = newKit('brand', id, 1)
  await createKit(UID, kit)
  const groups = kit.groups.map((g) =>
    g.role === 'logo' ? { ...g, files: logos } : g
  )
  const saved = await saveKit(UID, { ...kit, name, groups }, 1)
  if (!saved.ok) throw new Error(saved.why)
  return saved
}

describe('rolled back to the live build and forward again', () => {
  test('renamed here: the live build reads a whole brand kit, its logo a copy', async () => {
    const kit = await converted()
    const record = await loadKit(UID, kit.id)
    await saveKit(UID, { ...kit, name: '北屿二代' }, record?.rev ?? 0)
    await publishBrand(UID)

    const read = live.initBrandKit(UID)
    expect(read).toMatchObject({
      name: '北屿二代',
      colors: ['#1F3A5F', '#E9E2D6'],
      fonts: '优雅衬线',
      tone: '',
      points: [],
    })
    expect(read?.notes).toBe(kit.description)
    // A copy of the library file: neither it nor the picture the old kit had.
    expect([group(kit, 'logo')[0], 'u-logo']).not.toContain(read?.logo?.id)
    expect(read?.logo).toMatchObject({ w: 200, h: 100, clear: true })
    expect(await getImageBlob(read?.logo?.id ?? '', 'full')).not.toBeNull()
    expect(live.brandLines(read as BrandKit)).toContain('- 品牌名：北屿二代')
    // This tab's planner reads it too.
    expect(useBearDrawStore.getState().brandKit).toEqual(read)
    expect(brandOutOfStep(UID)).toBe(false)
  })

  test('renamed there: the new name comes in, nothing else changes', async () => {
    const kit = await converted()
    live.setBrandKit(UID, {
      ...live.initBrandKit(UID),
      name: '北屿 Pro',
    } as BrandKit)
    await reconcile(UID)
    const now = await only()
    expect(now.name).toBe('北屿 Pro')
    expect({ ...now, name: kit.name, updatedAt: 0 }).toEqual({
      ...kit,
      updatedAt: 0,
    })
  })

  test('a new logo there: it comes first in the Logo group, the old one after it', async () => {
    const kit = await converted()
    await putImage(UID, 'u-logo2', new Blob(['logo2'], { type: 'image/png' }))
    const logo2 = { id: 'u-logo2', w: 300, h: 300 }
    live.setBrandKit(UID, {
      ...live.initBrandKit(UID),
      logo: logo2,
    } as BrandKit)
    await reconcile(UID)
    const now = await only()
    const logos = group(now, 'logo')
    expect(logos).toHaveLength(2)
    expect(logos[1]).toBe(group(kit, 'logo')[0])
    const first = (await loadFiles(UID)).find((f) => f.id === logos[0])
    expect(first).toMatchObject({ from: 'u-logo2', w: 300, h: 300 })
  })

  test('a changed tone there: the description is written again from it', async () => {
    await converted()
    live.setBrandKit(UID, {
      ...live.initBrandKit(UID),
      tone: '热烈',
    } as BrandKit)
    await reconcile(UID)
    expect((await only()).description).toBe(
      'Tone: 热烈\nSelling points: 12 小时保温；一键开盖\n别用红色'
    )
  })

  test('deleted there: no kit is active, the kit itself stays', async () => {
    const kit = await converted()
    live.setBrandKit(UID, null)
    await reconcile(UID)
    expect(readNotes(UID)?.activeBrand).toBeNull()
    expect((await only()).id).toBe(kit.id)
  })

  test('set up again there after that: it becomes a second brand kit', async () => {
    await converted()
    live.setBrandKit(UID, null)
    await reconcile(UID)
    live.setBrandKit(UID, { ...SHAPES['no logo'], name: '南岸' })
    await reconcile(UID)
    const all = await kits()
    expect(all.map((k) => k.name).sort()).toEqual(['北屿', '南岸'])
    const active = readNotes(UID)?.activeBrand
    expect(all.find((k) => k.id === active)?.name).toBe('南岸')
  })

  test('its logo copy deleted by an older tab is copied again', async () => {
    await converted()
    await publishBrand(UID)
    const copy = live.initBrandKit(UID)?.logo?.id ?? ''
    await deleteImages([copy])
    await reconcile(UID)
    expect(await getImageBlob(copy, 'full')).not.toBeNull()
  })

  // The planner's copy holds the first 4000 characters of the description.
  test('a tone set there keeps the whole description, past 4000 characters', async () => {
    const long = `${'前'.repeat(4000)}${'尾'.repeat(2000)}`
    await describedHere(long)
    savedThere((d) => {
      d.tone = '活泼'
    })
    await reconcile(UID)
    expect((await only()).description).toBe(`Tone: 活泼\n${long}`)
  })

  test('only a new name saved there: the description stays as it was, though the dialog trims it', async () => {
    // Its first 4000 characters end in a line break the dialog trims off.
    const long = `${'a'.repeat(3999)}\n${'TAIL '.repeat(200)}`
    await describedHere(long)
    savedThere((d) => {
      d.name = '北屿二代'
    })
    await reconcile(UID)
    const now = await only()
    expect(now.name).toBe('北屿二代')
    expect(now.description).toBe(long)
  })

  test('its start rewritten there: the rest past 4000 characters stays after it', async () => {
    const long = `${'a'.repeat(3999)}\n${'TAIL '.repeat(200)}`
    await describedHere(long)
    savedThere((d) => {
      d.notes = d.notes.replace('aaa', 'bbb')
    })
    await reconcile(UID)
    expect((await only()).description).toBe(
      `bbb${'a'.repeat(3996)}\n${'TAIL '.repeat(200)}`
    )
  })

  test('two tabs taking in a logo set there keep one library file', async () => {
    live.setBrandKit(UID, SHAPES['no logo'])
    await reconcile(UID)
    await putImage(UID, 'u-logo2', new Blob(['logo2'], { type: 'image/png' }))
    savedThere((d) => {
      d.logo = { id: 'u-logo2', w: 200, h: 100 }
    })
    vi.resetModules()
    const other = await import('../lib/assets/brand-sync')
    // Both read the kit in use, then both look for the logo taken in
    // before, find none and take it in; one saves the kit first.
    const releaseFiles = idb.hold(ASSETS, 'files')
    const releaseKits = idb.hold(ASSETS, 'kits')
    const both = Promise.all([reconcile(UID), other.reconcile(UID)])
    await vi.waitFor(() => expect(idb.queued(ASSETS)).toBe(2))
    releaseKits()
    await vi.waitFor(() => expect(idb.queued(ASSETS)).toBe(2))
    releaseFiles()
    await both

    const logos = group(await only(), 'logo')
    expect(logos).toHaveLength(1)
    expect(idb.rows(ASSETS, 'files').map((f) => f.id)).toEqual(logos)
    expect(
      Object.keys(localStorage).filter((k) => k.startsWith('bear-draw.asset.'))
    ).toEqual([`bear-draw.asset.${UID}.${logos[0]}`])
    // The loser's picture is not left for a sweep, which spares library ids.
    const dayAgo = Date.now() - ORPHAN_AGE - 60_000
    for (const r of idb.rows('xiaoxiong-draw', 'images')) {
      idb.patch('xiaoxiong-draw', 'images', r.id as string, { at: dayAgo })
    }
    await sweepImages(UID)
    const library = idb
      .rows('xiaoxiong-draw', 'images')
      .map((r) => r.id as string)
      .filter((id) => id.startsWith('lf'))
    expect(library).toEqual(logos)
  })
})

describe('the brand kit the planner gets', () => {
  test('no kit active: the key goes, and the planner has no brand', async () => {
    await converted()
    await setActiveBrand(UID, null)
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(useBearDrawStore.getState().brandKit).toBeNull()
  })

  test('a logo whose picture is gone: the kit is given without a logo', async () => {
    const file = await logoFile('u-gone')
    await brandKit('k-gone', '北屿', [file.id])
    await deleteImages([file.id])
    await setActiveBrand(UID, 'k-gone')
    expect(readNotes(UID)?.activeBrand).toBe('k-gone')
    expect(useBearDrawStore.getState().brandKit).toMatchObject({
      name: '北屿',
      logo: null,
    })
    expect(brandOutOfStep(UID)).toBe(false)
  })

  test('a kit that cannot be made the one in use (full storage) leaves the one in use as it was', async () => {
    await brandKit('k-a', '品牌A')
    const file = await logoFile('u-b')
    await brandKit('k-b', '品牌B', [file.id])
    await setActiveBrand(UID, 'k-a')
    // Its logo's copy is refused.
    idb.failNextWrite('xiaoxiong-draw', 'images')
    await expect(setActiveBrand(UID, 'k-b')).rejects.toMatchObject({
      name: 'QuotaExceededError',
    })
    expect(readNotes(UID)?.activeBrand).toBe('k-a')
    expect(live.initBrandKit(UID)?.name).toBe('品牌A')
    // So an older build's change comes in on the kit it changed.
    savedThere((d) => {
      d.name = '品牌A 二代'
    })
    await reconcile(UID)
    expect((await loadKit(UID, 'k-a'))?.kit.name).toBe('品牌A 二代')
    expect((await loadKit(UID, 'k-b'))?.kit.name).toBe('品牌B')
  })

  test('a kit whose brand kit the browser refuses to write (full storage) is not made the one in use', async () => {
    await brandKit('k-a', '品牌A')
    await brandKit('k-b', '品牌B')
    await setActiveBrand(UID, 'k-a')
    const notesBefore = localStorage.getItem(`bear-draw.assets.${UID}`)
    // The notes are written; the planner's key after them is refused.
    const setItem = Storage.prototype.setItem
    const full = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function (this: Storage, k: string, v: string) {
        if (k === KEY) throw new DOMException('full', 'QuotaExceededError')
        setItem.call(this, k, v)
      })
    try {
      await expect(setActiveBrand(UID, 'k-b')).rejects.toMatchObject({
        name: 'QuotaExceededError',
      })
    } finally {
      full.mockRestore()
    }
    expect(localStorage.getItem(`bear-draw.assets.${UID}`)).toBe(notesBefore)
    expect(readNotes(UID)?.activeBrand).toBe('k-a')
    expect(live.initBrandKit(UID)?.name).toBe('品牌A')
    expect(useBearDrawStore.getState().brandKit?.name).toBe('品牌A')
    // Nothing is out of step: no kit is renamed after another.
    await reconcile(UID)
    expect((await loadKit(UID, 'k-a'))?.kit.name).toBe('品牌A')
    expect((await loadKit(UID, 'k-b'))?.kit.name).toBe('品牌B')
  })

  test('two kits made the one in use in turn: the later one stays, though the first one’s logo copies longer', async () => {
    const logo = await logoFile('u-first')
    await brandKit('k-first', '先点的', [logo.id])
    await brandKit('k-second', '后点的')
    const release = idb.hold('xiaoxiong-draw', 'images')
    let first: Promise<void>
    let second: Promise<void>
    try {
      first = setActiveBrand(UID, 'k-first')
      // The first one's logo copy is under way.
      await vi.waitFor(() =>
        expect(idb.queued('xiaoxiong-draw')).toBeGreaterThan(0)
      )
      second = setActiveBrand(UID, 'k-second')
      await new Promise((r) => setTimeout(r, 20))
    } finally {
      release()
    }
    await Promise.all([first, second])
    expect(readNotes(UID)?.activeBrand).toBe('k-second')
    expect(live.initBrandKit(UID)?.name).toBe('后点的')
    expect(useBearDrawStore.getState().brandKit?.name).toBe('后点的')
  })

  test.each([
    ['opened', () => useBearDrawStore.getState().init(UID, [])],
    [
      'told by another tab',
      () => {
        window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
      },
    ],
  ])(
    'a kit stored before selling points were kept, %s: this page holds it whole and the planner reads it',
    async (_, readIn) => {
      const stop = watchBrand(UID)
      live.setBrandKit(UID, OLDER)
      const stored = localStorage.getItem(KEY)
      readIn()
      const brand = useBearDrawStore.getState().brandKit
      expect(brand).toEqual({
        ...OLDER,
        points: [],
        notes: '',
      })
      const { createProject } = await import('../lib/engine')
      const prompt = buildSystemPrompt({
        skills: [],
        project: createProject('sample'),
        brand,
      })
      expect(prompt).toContain('北屿')
      // The key keeps the bytes the older build wrote.
      expect(localStorage.getItem(KEY)).toBe(stored)
      await reconcile(UID)
      stop()
    }
  )

  test('two tabs: the kit in use saved in one does not undo another made the one in use in the other', async () => {
    const one = await logoFile('u-1')
    const two = await logoFile('u-2')
    const k1 = await brandKit('k-1', '一号', [one.id])
    await brandKit('k-2', '二号')
    await setActiveBrand(UID, 'k-1')
    // Tab A: the kit's page puts a new logo first and saves.
    const saved = await saveKit(
      UID,
      {
        ...k1.kit,
        groups: k1.kit.groups.map((g) =>
          g.role === 'logo' ? { ...g, files: [two.id, one.id] } : g
        ),
      },
      k1.rev
    )
    if (!saved.ok) throw new Error(saved.why)
    vi.resetModules()
    const tabB = await import('../lib/assets/brand-sync')
    // Tab B: 设为生效 on 二号 a moment later.
    await Promise.all([publishBrand(UID), tabB.setActiveBrand(UID, 'k-2')])
    expect(readNotes(UID)?.activeBrand).toBe('k-2')
    expect(live.initBrandKit(UID)?.name).toBe('二号')
  })

  test('its description is given as the brand’s description', async () => {
    const kit = await converted()
    await publishBrand(UID)
    const p: Project = {
      id: 'p',
      title: 'p',
      createdAt: 1,
      updatedAt: 1,
      cost: 0,
      messages: [],
      transcript: [],
      scene: { v: 2, background: null, items: [] },
    }
    const brand = useBearDrawStore.getState().brandKit
    const prompt = buildSystemPrompt({ skills: [], project: p, brand })
    expect(prompt).toContain(`- 品牌说明：${kit.description}`)
  })

  test('its logo sent with a picture is a copy: no project names a library file', async () => {
    await converted()
    await publishBrand(UID)
    const logo = useBearDrawStore.getState().brandKit?.logo?.id ?? ''
    // What lib/agent/plan.ts stores for a picture drawn with the logo.
    const p: Project = {
      id: 'p',
      title: 'p',
      createdAt: 1,
      updatedAt: 1,
      cost: 0,
      messages: [
        {
          id: 'a',
          role: 'agent',
          mode: 'agent',
          status: 'done',
          startedAt: 1,
          cost: 0,
          parts: [
            {
              id: 'pg',
              type: 'progress',
              groupId: 'g',
              items: [
                {
                  id: 'it',
                  nodeId: 'n',
                  label: 'x',
                  model: 'm',
                  prompt: 'p',
                  status: 'done',
                  job: {
                    model: 'm',
                    prompt: 'p',
                    transparent: false,
                    inputs: [logo],
                    ratio: 'auto',
                  },
                },
              ],
            },
          ],
        },
      ],
      transcript: [],
      scene: { v: 2, background: null, items: [] },
    }
    await saveProject(UID, p, null)
    const text = JSON.stringify(await allProjectRecords())
    expect(text).toContain(logo)
    for (const f of idb.rows(ASSETS, 'files')) {
      expect(text).not.toContain(f.id as string)
    }
  })
})

describe('the page keeps the brand kit in step', () => {
  test('another tab’s brand kit shows here and comes into 我的素材', async () => {
    const stop = watchBrand(UID)
    const kit = SHAPES['no logo']
    localStorage.setItem(KEY, JSON.stringify(kit))
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    expect(useBearDrawStore.getState().brandKit).toEqual(kit)
    await vi.waitFor(async () =>
      expect((await kits()).map((k) => k.name)).toEqual(['北屿'])
    )
    stop()
  })

  test('the page, once idle, takes in a kit stored before 我的素材', async () => {
    live.setBrandKit(UID, SHAPES['no logo'])
    let idle: (() => void) | null = null
    vi.stubGlobal('requestIdleCallback', (fn: () => void) => {
      idle = fn
      return 1
    })
    vi.stubGlobal('cancelIdleCallback', () => undefined)
    const stop = watchBrand(UID)
    expect(await kits()).toEqual([])
    ;(idle as (() => void) | null)?.()
    await vi.waitFor(async () => expect(await kits()).toHaveLength(1))
    stop()
    vi.unstubAllGlobals()
    vi.stubGlobal('indexedDB', idb.indexedDB)
  })

  test('the page, once idle, copies again a logo copy an older tab deleted', async () => {
    await converted()
    await publishBrand(UID)
    const copy = useBearDrawStore.getState().brandKit?.logo?.id ?? ''
    // An older tab deletes a project sent with it; the key stays as it was.
    await deleteImages([copy])
    expect(brandOutOfStep(UID)).toBe(false)
    let idle: (() => void) | null = null
    vi.stubGlobal('requestIdleCallback', (fn: () => void) => {
      idle = fn
      return 1
    })
    vi.stubGlobal('cancelIdleCallback', () => undefined)
    const stop = watchBrand(UID)
    ;(idle as (() => void) | null)?.()
    await vi.waitFor(async () =>
      expect(await getImageBlob(copy, 'full')).not.toBeNull()
    )
    stop()
    vi.unstubAllGlobals()
    vi.stubGlobal('indexedDB', idb.indexedDB)
  })

  test('an older build saving the brand kit puts it out of step until taken in', async () => {
    await converted()
    expect(brandOutOfStep(UID)).toBe(false)
    live.setBrandKit(UID, { ...SHAPES['no logo'], name: '新' })
    expect(brandOutOfStep(UID)).toBe(true)
    await reconcile(UID)
    expect((await only()).name).toBe('新')
    expect(brandOutOfStep(UID)).toBe(false)
  })
})

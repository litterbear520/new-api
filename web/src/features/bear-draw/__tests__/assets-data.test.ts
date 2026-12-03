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

import { getImageBlob, putImage } from '@/features/draw/lib/storage'

import { assetKey } from '../lib/assets/derive'
import {
  deleteFile,
  KeyRefused,
  loadFiles,
  NotAPicture,
  PictureGone,
  restoreKeys,
  takeIn,
  takeOut,
  TooLarge,
} from '../lib/assets/files'
import { fetchPicture } from '../lib/assets/import-url'
import {
  createKit,
  loadKit,
  loadKits,
  newKit,
  saveKit,
} from '../lib/assets/kits'
import { FILE_MAX_BYTES, type Kit } from '../lib/assets/types'
import { fakeIdb } from './fake-idb'

/*
 * 我的素材's data (step 1 of batch ⑥): files coming into and going out of
 * the library, kits saved by version, two tabs at once, two accounts.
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

const png = (text = 'pixels') => new Blob([text], { type: 'image/png' })
const upload = (name = 'logo.png') =>
  takeIn(UID, { origin: 'upload', blob: png(name), name })

const storedImages = () => idb.rows(DRAW, 'images').map((r) => r.id as string)
const storedFiles = () => idb.rows(ASSETS, 'files').map((r) => r.id as string)
const keys = () =>
  Object.keys(localStorage).filter((k) => k.startsWith('bear-draw.asset.'))
/** Library records whose placeholder key is missing: there must never be any. */
const recordsWithoutKey = () =>
  idb
    .rows(ASSETS, 'files')
    .filter(
      (r) =>
        localStorage.getItem(assetKey(r.uid as number, r.id as string)) === null
    )

beforeEach(() => {
  idb.clear()
  localStorage.clear()
})
afterEach(() => {
  vi.restoreAllMocks()
})

async function kitWith(fileIds: string[], uid = UID): Promise<Kit> {
  const kit = newKit('custom', `k-${Math.random()}`, 1)
  kit.name = '小熊杯'
  await createKit(uid, kit)
  if (!fileIds.length) return kit
  const saved = await saveKit(
    uid,
    { ...kit, groups: [{ ...kit.groups[0], files: fileIds }] },
    1
  )
  if (!saved.ok) throw new Error(saved.why)
  return saved.kit
}

describe('a file coming in', () => {
  test('an upload is stored: its record, its picture and its key', async () => {
    const { file, fresh } = await upload()
    expect(fresh).toBe(true)
    expect(file).toMatchObject({
      name: 'logo.png',
      type: 'image/png',
      w: 640,
      h: 480,
      origin: 'upload',
    })
    expect(await loadFiles(UID)).toEqual([file])
    expect(await getImageBlob(file.id, 'full')).not.toBeNull()
    expect(keys()).toEqual([assetKey(UID, file.id)])
  })

  test('stopped after any of its three steps, no record is without its key', async () => {
    const releaseImages = idb.hold(DRAW, 'images')
    const releaseFiles = idb.hold(ASSETS, 'files')
    const adding = upload()
    // 1. the key is written, nothing else yet
    await vi.waitFor(() => expect(keys()).toHaveLength(1))
    expect(storedImages()).toEqual([])
    expect(recordsWithoutKey()).toEqual([])
    // 2. the picture is stored, the record is not yet
    releaseImages()
    await vi.waitFor(() => expect(storedImages()).toHaveLength(1))
    expect(storedFiles()).toEqual([])
    expect(recordsWithoutKey()).toEqual([])
    // 3. the record
    releaseFiles()
    const { file } = await adding
    expect(storedFiles()).toEqual([file.id])
    expect(recordsWithoutKey()).toEqual([])
  })

  test.each([
    ['the picture', DRAW, 'images'],
    ['the record', ASSETS, 'files'],
  ])('a full disk when storing %s stores nothing', async (_, db, store) => {
    idb.failNextWrite(db, store)
    await expect(upload()).rejects.toMatchObject({ name: 'QuotaExceededError' })
    expect(storedFiles()).toEqual([])
    expect(storedImages()).toEqual([])
    expect(keys()).toEqual([])
  })

  test('a placeholder localStorage refuses stores nothing', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await expect(upload()).rejects.toBeInstanceOf(KeyRefused)
    expect(storedImages()).toEqual([])
    expect(storedFiles()).toEqual([])
  })

  test('a file that is not a picture is refused', async () => {
    await expect(
      takeIn(UID, {
        origin: 'upload',
        blob: new Blob(['x'], { type: 'video/mp4' }),
        name: 'a.mp4',
      })
    ).rejects.toBeInstanceOf(NotAPicture)
    expect(storedImages()).toEqual([])
  })

  test('导入 URL stops past 32 MB when the browser gives the body whole, not as a stream', async () => {
    const big = new Uint8Array(FILE_MAX_BYTES + 1)
    big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      headers: new Headers(),
      body: null,
      arrayBuffer: async () => big.buffer,
    } as unknown as Response)
    await expect(
      fetchPicture('https://example.com/huge.png')
    ).rejects.toBeInstanceOf(TooLarge)
  })

  test('a project picture comes in as a copy, once', async () => {
    await putImage(UID, 'u-canvas', png('canvas'))
    const img = { id: 'u-canvas', w: 1024, h: 768 }
    const first = await takeIn(UID, { origin: 'picture', img, name: '主图' })
    expect(first.fresh).toBe(true)
    expect(first.file.id).not.toBe('u-canvas')
    expect(first.file).toMatchObject({
      w: 1024,
      h: 768,
      from: 'u-canvas',
      name: '主图',
    })
    expect(await (await getImageBlob(first.file.id, 'full'))?.text()).toBe(
      'canvas'
    )

    const again = await takeIn(UID, { origin: 'picture', img, name: '主图' })
    expect(again).toEqual({ file: first.file, fresh: false })
    expect(storedFiles()).toEqual([first.file.id])
  })

  test('a project picture that is gone is not taken in', async () => {
    const img = { id: 'u-gone', w: 1, h: 1 }
    await expect(
      takeIn(UID, { origin: 'picture', img, name: 'x' })
    ).rejects.toBeInstanceOf(PictureGone)
    expect(storedFiles()).toEqual([])
    expect(keys()).toEqual([])
  })

  test('keys cleared from localStorage come back when the library loads', async () => {
    const { file } = await upload()
    localStorage.clear()
    await restoreKeys(UID)
    expect(keys()).toEqual([assetKey(UID, file.id)])
  })
})

describe('a file going out', () => {
  test('a project gets a copy of its own, the same in every tab, never the library id', async () => {
    const { file } = await upload()
    const a = await takeOut(UID, file, 'p1')
    const b = await takeOut(UID, file, 'p1')
    const other = await takeOut(UID, file, 'p2')
    expect(a).toEqual({ id: b.id, w: 640, h: 480 })
    expect(other.id).not.toBe(a.id)
    for (const copy of [a, other]) {
      expect(copy.id).not.toContain(file.id)
      expect(await (await getImageBlob(copy.id, 'full'))?.text()).toBe(
        'logo.png'
      )
    }
    expect(storedImages().sort()).toEqual([a.id, file.id, other.id].sort())
  })
})

describe('a file deleted while a kit adds it (two tabs)', () => {
  test('deleted first: the kit is not saved with it', async () => {
    const { file } = await upload()
    const kit = await kitWith([])
    const withFile = {
      ...kit,
      groups: [{ ...kit.groups[0], files: [file.id] }],
    }
    const [deleted, saved] = await Promise.all([
      deleteFile(UID, file.id),
      saveKit(UID, withFile, 1),
    ])
    expect(deleted).toEqual({ ok: true })
    expect(saved).toEqual({ ok: false, why: 'file-gone' })
    expect((await loadKit(UID, kit.id))?.kit.groups[0].files).toEqual([])
    expect(storedFiles()).toEqual([])
    expect(storedImages()).toEqual([])
    expect(keys()).toEqual([])
  })

  test('added first: the delete is refused, naming the kit, and the file stays', async () => {
    const { file } = await upload()
    const kit = await kitWith([])
    const withFile = {
      ...kit,
      groups: [{ ...kit.groups[0], files: [file.id] }],
    }
    const [saved, deleted] = await Promise.all([
      saveKit(UID, withFile, 1),
      deleteFile(UID, file.id),
    ])
    expect(saved).toMatchObject({ ok: true, rev: 2 })
    expect(deleted).toEqual({
      ok: false,
      kits: [{ id: kit.id, name: '小熊杯' }],
    })
    expect(storedFiles()).toEqual([file.id])
    expect(await getImageBlob(file.id, 'full')).not.toBeNull()
    expect(keys()).toEqual([assetKey(UID, file.id)])
  })

  test('a delete stopped after the record keeps the key', async () => {
    const { file } = await upload()
    const release = idb.hold(DRAW, 'images')
    const deleting = deleteFile(UID, file.id)
    await vi.waitFor(() => expect(storedFiles()).toEqual([]))
    expect(keys()).toEqual([assetKey(UID, file.id)])
    release()
    await deleting
    expect(storedImages()).toEqual([])
    expect(keys()).toEqual([])
  })
})

describe('saving a kit', () => {
  test('a save on a version another tab saved over writes nothing', async () => {
    const kit = await kitWith([])
    expect(await saveKit(UID, { ...kit, name: 'A' }, 1)).toMatchObject({
      ok: true,
      rev: 2,
    })
    expect(await saveKit(UID, { ...kit, name: 'B' }, 1)).toEqual({
      ok: false,
      why: 'changed',
    })
    expect((await loadKit(UID, kit.id))?.kit.name).toBe('A')
  })

  test('a kit deleted meanwhile is not stored again', async () => {
    expect(await saveKit(UID, newKit('product', 'k-none', 1), 1)).toEqual({
      ok: false,
      why: 'deleted',
    })
    expect(idb.rows(ASSETS, 'kits')).toEqual([])
  })

  test('a group naming a file that is gone (bad data) drops it on the next save', async () => {
    const { file } = await upload()
    const kit = await kitWith([file.id])
    idb.patch(ASSETS, 'kits', kit.id, {
      groups: [{ ...kit.groups[0], files: ['lf-lost', file.id] }],
    })
    const saved = await saveKit(
      UID,
      { ...kit, groups: [{ ...kit.groups[0], files: ['lf-lost', file.id] }] },
      2
    )
    expect(saved).toMatchObject({ ok: true })
    expect((await loadKit(UID, kit.id))?.kit.groups[0].files).toEqual([file.id])
  })

  test('names past their limits are cut, an emptied group name keeps the old one', async () => {
    const kit = await kitWith([])
    await saveKit(
      UID,
      {
        ...kit,
        name: '名'.repeat(200),
        description: 'x'.repeat(20_000),
        groups: [{ ...kit.groups[0], name: '  ' }],
      },
      1
    )
    const stored = (await loadKit(UID, kit.id))?.kit
    expect(stored?.name).toHaveLength(160)
    expect(stored?.description).toHaveLength(16_000)
    expect(stored?.groups[0].name).toBe(kit.groups[0].name)
  })

  test('the other tabs hear of a save on the library’s channel, not the projects’', async () => {
    const heard = { assets: [] as unknown[], projects: [] as unknown[] }
    const assets = new BroadcastChannel('bear-draw.assets')
    const projects = new BroadcastChannel('bear-draw.projects')
    assets.addEventListener('message', (e) => heard.assets.push(e.data))
    projects.addEventListener('message', (e) => heard.projects.push(e.data))
    const kit = await kitWith([])
    await saveKit(UID, { ...kit, name: 'A' }, 1)
    await vi.waitFor(() =>
      expect(heard.assets).toContainEqual({ id: kit.id, rev: 2, uid: UID })
    )
    expect(heard.projects).toEqual([])
    assets.close()
    projects.close()
  })
})

describe('two accounts on one browser (L-23)', () => {
  test('each sees and changes only its own kits and files', async () => {
    const { file } = await upload()
    const mine = await kitWith([file.id])
    const theirs = await kitWith([], 8)

    expect((await loadKits(UID)).map((r) => r.kit.id)).toEqual([mine.id])
    expect((await loadKits(8)).map((r) => r.kit.id)).toEqual([theirs.id])
    expect(await loadFiles(8)).toEqual([])
    expect(await loadKit(8, mine.id)).toBeNull()

    expect(await saveKit(8, { ...mine, name: 'x' }, 2)).toEqual({
      ok: false,
      why: 'deleted',
    })
    await deleteFile(8, file.id)
    expect(storedFiles()).toEqual([file.id])
    expect(keys()).toEqual([`bear-draw.asset.${UID}.${file.id}`])
  })
})

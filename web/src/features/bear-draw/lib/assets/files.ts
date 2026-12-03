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
import {
  copyBlob,
  prepareImage,
  revokeImageUrls,
} from '@/features/draw/lib/images'
import {
  copyImage,
  deleteImages,
  putImage,
  requestPersistence,
} from '@/features/draw/lib/storage'
import { newId } from '@/stores/bear-draw-store'

import type { ImageRef } from '../../types'
import { IMAGE_TYPES } from '../attachments'
import { committed, done, FILES, KITS, openAssets } from './db'
import { adoptedId, assetKey, missingKeys, shownName } from './derive'
import {
  FILE_MAX_BYTES,
  type LibraryFile,
  type StoredFile,
  type StoredKit,
} from './types'

/*
 * A library file's picture id never leaves the library: files come in
 * (takeIn) and go out (takeOut) as copies. Older builds delete the pictures
 * a project or conversation mentions when it is deleted, so a picture
 * shared with one could go with it; a library id is mentioned by none.
 *
 * Each file also has a placeholder key in localStorage, which older builds'
 * sweep reads. A file comes in key first, then picture, then record, and
 * goes record first, then picture, then key: stopped anywhere, what is left
 * is an extra key or picture, never a record without its key.
 */

/** The picture to take in is not stored (any more). */
export class PictureGone extends Error {}
/** Not a picture this page takes, or one that cannot be read. */
export class NotAPicture extends Error {}
/** Over FILE_MAX_BYTES. */
export class TooLarge extends Error {}
/** localStorage refused the placeholder (private window, full storage): nothing was stored. */
export class KeyRefused extends Error {}

export type Intake =
  | { origin: 'upload' | 'url'; blob: Blob; name: string }
  /** A picture of a project (a canvas picture, the old brand logo). */
  | { origin: 'picture'; img: ImageRef; name: string }

function keepKey(uid: number, id: string) {
  try {
    localStorage.setItem(assetKey(uid, id), '')
  } catch {
    throw new KeyRefused()
  }
}

function dropKey(uid: number, id: string) {
  try {
    localStorage.removeItem(assetKey(uid, id))
  } catch {
    // Left over: it only keeps a picture nothing else needs.
  }
}

const withoutUid = ({ uid: _uid, ...file }: StoredFile): LibraryFile => file

/** This user's library files, newest first. */
export async function loadFiles(uid: number): Promise<LibraryFile[]> {
  const db = await openAssets()
  const tx = db.transaction(FILES, 'readonly')
  const rows = (await done(
    tx.objectStore(FILES).index('uid').getAll(uid)
  )) as StoredFile[]
  return rows.map(withoutUid).sort((a, b) => b.at - a.at)
}

async function putFile(uid: number, file: LibraryFile) {
  const db = await openAssets()
  const tx = db.transaction(FILES, 'readwrite')
  tx.objectStore(FILES).put({ ...file, uid } satisfies StoredFile)
  await committed(tx)
}

/** Reads an upload's bytes and size; throws NotAPicture or TooLarge. */
async function readPicture(blob: Blob) {
  if (!IMAGE_TYPES.test(blob.type)) throw new NotAPicture()
  if (blob.size > FILE_MAX_BYTES) throw new TooLarge()
  try {
    const bytes = await copyBlob(blob)
    const keepAlpha = bytes.type === 'image/png' || bytes.type === 'image/webp'
    return { bytes, ...(await prepareImage(bytes, keepAlpha)) }
  } catch {
    throw new NotAPicture()
  }
}

type Picture = Awaited<ReturnType<typeof readPicture>>

/** Stores an upload's picture as `id`; returns its file. */
async function storeUpload(
  uid: number,
  id: string,
  { bytes, thumb, w, h, clear }: Picture,
  src: Extract<Intake, { origin: 'upload' | 'url' }>
): Promise<LibraryFile> {
  await putImage(uid, id, bytes, thumb)
  return {
    id,
    name: src.name,
    type: bytes.type,
    bytes: bytes.size,
    w,
    h,
    ...(clear ? { clear: true } : {}),
    at: Date.now(),
    origin: src.origin,
  }
}

/** Stores a copy of a project's picture as `id`; returns its file. */
async function storeCopy(
  uid: number,
  id: string,
  src: Extract<Intake, { origin: 'picture' }>
): Promise<LibraryFile> {
  const blob = await copyImage(uid, src.img.id, id)
  if (!blob) throw new PictureGone()
  return {
    id,
    name: src.name,
    type: blob.type,
    bytes: blob.size,
    w: src.img.w,
    h: src.img.h,
    ...(src.img.clear ? { clear: true } : {}),
    at: Date.now(),
    origin: 'picture',
    from: src.img.id,
  }
}

/**
 * Puts a file into the library under a new id. A project's picture taken
 * in before comes back as the file it became (`fresh` false). Throws
 * NotAPicture, TooLarge, PictureGone, KeyRefused, or the storage's
 * QuotaExceededError, storing nothing then.
 */
export async function takeIn(
  uid: number,
  src: Intake
): Promise<{ file: LibraryFile; fresh: boolean }> {
  let store: (id: string) => Promise<LibraryFile>
  if (src.origin === 'picture') {
    const known = (await loadFiles(uid)).find((f) => f.from === src.img.id)
    if (known) return { file: known, fresh: false }
    store = (id) => storeCopy(uid, id, src)
  } else {
    const picture = await readPicture(src.blob)
    store = (id) => storeUpload(uid, id, picture, src)
  }
  const id = newId('lf')
  keepKey(uid, id)
  try {
    const file = await store(id)
    await putFile(uid, file)
    requestPersistence()
    return { file, fresh: true }
  } catch (error) {
    // Nothing points at it yet; what a failed clean-up leaves, the sweep takes.
    await deleteImages([id]).catch(() => undefined)
    dropKey(uid, id)
    throw error
  }
}

/**
 * A copy of library file `file` for project `projectId` (a brand kit's
 * logo: brandProject). Each file is copied once per project: every tab
 * gets the same id and the same picture. Throws PictureGone when the
 * file's picture is not stored.
 */
export async function takeOut(
  uid: number,
  file: Pick<LibraryFile, 'id' | 'w' | 'h' | 'clear'>,
  projectId: string
): Promise<ImageRef> {
  const id = adoptedId(file.id, projectId)
  if (!(await copyImage(uid, file.id, id))) throw new PictureGone()
  return { id, w: file.w, h: file.h, ...(file.clear ? { clear: true } : {}) }
}

/** What the brand kit's logo copy is filed under (takeOut). */
export const brandProject = (uid: number) => `brand.${uid}`

export type FileDeleted =
  | { ok: true }
  /** Kits whose groups still hold it: take it out of them first. */
  | { ok: false; kits: { id: string; name: string }[] }

/**
 * Deletes a library file no kit uses: its record, then its picture, then
 * its key. Whether a kit uses it is read in the same transaction that
 * deletes the record, so a kit saved with it in another tab either comes
 * first (and the file stays) or finds it gone (saveKit).
 */
export async function deleteFile(
  uid: number,
  id: string
): Promise<FileDeleted> {
  const db = await openAssets()
  const tx = db.transaction([KITS, FILES], 'readwrite')
  const files = tx.objectStore(FILES)
  const row = files.get(id)
  const kits = tx.objectStore(KITS).index('uid').getAll(uid)
  let using: StoredKit[] = []
  let mine = false
  kits.addEventListener('success', () => {
    mine = (row.result as StoredFile | undefined)?.uid === uid
    using = (kits.result as StoredKit[]).filter((k) =>
      k.groups.some((g) => g.files.includes(id))
    )
    if (mine && !using.length) files.delete(id)
  })
  await committed(tx)
  if (using.length) {
    return {
      ok: false,
      kits: using.map((k) => ({ id: k.id, name: shownName(k) })),
    }
  }
  if (!mine) return { ok: true }
  await deleteImages([id])
  revokeImageUrls([id])
  dropKey(uid, id)
  return { ok: true }
}

/**
 * Writes the placeholder keys this user's files lack (localStorage was
 * cleared, IndexedDB was not). Runs whenever the library's code loads.
 */
export async function restoreKeys(uid: number): Promise<void> {
  const files = await loadFiles(uid)
  const has = (key: string) => localStorage.getItem(key) !== null
  for (const key of missingKeys(uid, files, has)) {
    localStorage.setItem(key, '')
  }
}

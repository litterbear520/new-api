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

/*
 * IndexedDB `xiaoxiong-assets` (version 1): `kits` and `files`, each keyed
 * by id with an index on the user id. A database of its own, so the two
 * that older builds open at version 1 never change version.
 */

const DB_NAME = 'xiaoxiong-assets'
export const KITS = 'kits'
export const FILES = 'files'

let dbPromise: Promise<IDBDatabase> | null = null

export function openAssets(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'))
      return
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.addEventListener('upgradeneeded', () => {
      const db = req.result
      db.createObjectStore(KITS, { keyPath: 'id' }).createIndex('uid', 'uid')
      db.createObjectStore(FILES, { keyPath: 'id' }).createIndex('uid', 'uid')
    })
    req.addEventListener('success', () => resolve(req.result))
    req.addEventListener('error', () =>
      reject(req.error ?? new Error('IndexedDB open failed'))
    )
  })
  dbPromise.catch(() => {
    dbPromise = null
  })
  return dbPromise
}

export function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.addEventListener('success', () => resolve(req.result))
    req.addEventListener('error', () =>
      reject(req.error ?? new Error('IndexedDB request failed'))
    )
  })
}

export function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => resolve())
    tx.addEventListener('error', () =>
      reject(tx.error ?? new Error('IndexedDB write failed'))
    )
    tx.addEventListener('abort', () =>
      reject(tx.error ?? new Error('IndexedDB write aborted'))
    )
  })
}

/**
 * The picture ids of every library file of every account on this browser.
 * Without IndexedDB (some private windows) there is no library: none.
 */
export async function libraryFileIds(): Promise<Set<string>> {
  if (typeof indexedDB === 'undefined') return new Set()
  const db = await openAssets()
  const tx = db.transaction(FILES, 'readonly')
  const rows = (await done(tx.objectStore(FILES).getAll())) as { id: string }[]
  return new Set(rows.map((r) => r.id))
}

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
import { t } from 'i18next'

import { newId } from '@/stores/bear-draw-store'

import { committed, done, FILES, KITS, openAssets } from './db'
import {
  DEFAULT_GROUPS,
  DESCRIPTION_MAX,
  GROUP_NAME_MAX,
  GROUPS_MAX,
  type Kit,
  type KitKind,
  type KitRecord,
  NAME_MAX,
  type StoredFile,
  type StoredKit,
} from './types'

/*
 * Kits are saved like projects: each record has a version (`rev`), and a
 * save lands only on the version the tab read, so two tabs never overwrite
 * each other's kit unseen. After a save the other tabs hear of it on a
 * channel of its own: older tabs read every message on the projects'
 * channel as a project's.
 */

export type KitSaved =
  | { ok: true; rev: number; kit: Kit }
  /**
   * changed: another tab saved it since. deleted: it is gone. file-gone: a
   * file added to a group was deleted meanwhile. Nothing was written.
   */
  | { ok: false; why: 'changed' | 'deleted' | 'file-gone' }

export type KitNews = { id: string; rev: number | null; uid: number }

const CHANNEL = 'bear-draw.assets'
let channel: BroadcastChannel | null = null

/** The library's channel; null without BroadcastChannel. */
function open(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  channel ??= new BroadcastChannel(CHANNEL)
  return channel
}

function announce(news: KitNews) {
  try {
    open()?.postMessage(news)
  } catch {
    // A closing page: the version check still guards the next save.
  }
}

/**
 * Calls `fn` with each save or delete another tab announces (this tab's
 * own are not heard: they go out on the same channel). Returns a stop.
 */
export function onKitNews(fn: (news: KitNews) => void): () => void {
  const ch = open()
  if (!ch) return () => {}
  const listener = (e: MessageEvent) => {
    const news = e.data as Partial<KitNews> | null
    if (typeof news?.id !== 'string' || typeof news.uid !== 'number') return
    fn({
      id: news.id,
      rev: typeof news.rev === 'number' ? news.rev : null,
      uid: news.uid,
    })
  }
  ch.addEventListener('message', listener)
  return () => ch.removeEventListener('message', listener)
}

/** A new empty kit of `kind` with its groups, named in the page's language. */
export function newKit(
  kind: KitKind,
  id: string,
  now: number,
  label: (name: string) => string = (name) => t(name)
): Kit {
  return {
    id,
    kind,
    name: '',
    description: '',
    groups: DEFAULT_GROUPS[kind].map(([role, name]) => ({
      id: newId('g'),
      role,
      name: label(name),
      files: [],
    })),
    ...(kind === 'brand' ? { brand: { colors: [], fonts: '' } } : {}),
    createdAt: now,
    updatedAt: now,
  }
}

const withoutStored = ({ uid: _uid, rev, ...kit }: StoredKit): KitRecord => ({
  kit,
  rev,
})

/** Stores a new kit; rejects with a ConstraintError when its id is taken. */
export async function createKit(uid: number, kit: Kit): Promise<void> {
  const db = await openAssets()
  const tx = db.transaction(KITS, 'readwrite')
  tx.objectStore(KITS).add({ ...kit, uid, rev: 1 } satisfies StoredKit)
  await committed(tx)
  announce({ id: kit.id, rev: 1, uid })
}

/** This user's kits, last saved first. */
export async function loadKits(uid: number): Promise<KitRecord[]> {
  const db = await openAssets()
  const tx = db.transaction(KITS, 'readonly')
  const rows = (await done(
    tx.objectStore(KITS).index('uid').getAll(uid)
  )) as StoredKit[]
  return rows
    .map(withoutStored)
    .sort((a, b) => b.kit.updatedAt - a.kit.updatedAt)
}

/** One of this user's kits, or null. */
export async function loadKit(
  uid: number,
  id: string
): Promise<KitRecord | null> {
  const db = await openAssets()
  const tx = db.transaction(KITS, 'readonly')
  const row = (await done(tx.objectStore(KITS).get(id))) as
    | StoredKit
    | undefined
  return row && row.uid === uid ? withoutStored(row) : null
}

/**
 * `kit` as stored over `stored`: within the limits, an emptied group name
 * kept as it was, each file once per group, files no longer there left out.
 */
function cleanKit(
  kit: Kit,
  stored: StoredKit,
  there: Set<string>,
  now: number
): Kit {
  const oldName = new Map(stored.groups.map((g) => [g.id, g.name]))
  return {
    ...kit,
    kind: stored.kind,
    name: kit.name.slice(0, NAME_MAX),
    description: kit.description.slice(0, DESCRIPTION_MAX),
    groups: kit.groups.slice(0, GROUPS_MAX).map((g) => ({
      ...g,
      name: g.name.trim().slice(0, GROUP_NAME_MAX) || (oldName.get(g.id) ?? ''),
      files: [...new Set(g.files)].filter((id) => there.has(id)),
    })),
    createdAt: stored.createdAt,
    updatedAt: now,
  }
}

/**
 * Stores `kit` if the stored record is still version `rev`. Files and the
 * kit are read in the same transaction, so a file deleted in another tab
 * is never added to a group; one already in a group that is gone is left
 * out.
 */
export async function saveKit(
  uid: number,
  kit: Kit,
  rev: number
): Promise<KitSaved> {
  const db = await openAssets()
  const tx = db.transaction([KITS, FILES], 'readwrite')
  const kits = tx.objectStore(KITS)
  const read = kits.get(kit.id)
  const owned = tx.objectStore(FILES).index('uid').getAll(uid)
  let result: KitSaved | null = null
  owned.addEventListener('success', () => {
    const row = read.result as StoredKit | undefined
    if (!row || row.uid !== uid) {
      result = { ok: false, why: 'deleted' }
      return
    }
    if (row.rev !== rev) {
      result = { ok: false, why: 'changed' }
      return
    }
    const there = new Set((owned.result as StoredFile[]).map((f) => f.id))
    const had = new Set(row.groups.flatMap((g) => g.files))
    const added = kit.groups
      .flatMap((g) => g.files)
      .filter((id) => !had.has(id))
    if (added.some((id) => !there.has(id))) {
      result = { ok: false, why: 'file-gone' }
      return
    }
    const next = cleanKit(kit, row, there, Date.now())
    kits.put({ ...next, uid, rev: rev + 1 } satisfies StoredKit)
    result = { ok: true, rev: rev + 1, kit: next }
  })
  await committed(tx)
  const saved = result as KitSaved | null
  if (!saved) throw new Error('IndexedDB read failed')
  if (saved.ok) announce({ id: kit.id, rev: saved.rev, uid })
  return saved
}

/** Deletes a kit; its files stay in the library. */
export async function deleteKit(uid: number, id: string): Promise<void> {
  const db = await openAssets()
  const tx = db.transaction(KITS, 'readwrite')
  const kits = tx.objectStore(KITS)
  const read = kits.get(id)
  read.addEventListener('success', () => {
    if ((read.result as StoredKit | undefined)?.uid === uid) kits.delete(id)
  })
  await committed(tx)
  announce({ id, rev: null, uid })
}

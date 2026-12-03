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
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { isQuotaError } from '@/features/draw/lib/storage'

import { publishBrand, readNotes } from '../../lib/assets/brand-sync'
import { loadFiles } from '../../lib/assets/files'
import {
  type KitSaved,
  loadKit,
  onKitNews,
  saveKit,
} from '../../lib/assets/kits'
import type { Kit } from '../../lib/assets/types'

/*
 * The kit page's saving (L-07, L-08), as the replica's schedule and save:
 * typing saves 220 ms after it stops, other changes at once, one save at a
 * time. A save lands only on the version this page read; when another tab
 * saved first, saving stops until 载入最新内容. Another tab's save is
 * taken in silently while this page has nothing unsaved.
 */

export type SaveStatus =
  /** Nothing changed since the kit was read. */
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  /** Saving stopped: another tab saved this kit first. */
  | { kind: 'conflict' }
  /** The last save failed (full storage); the next change tries again. */
  | { kind: 'failed'; quota: boolean }

export type KitPage =
  | { phase: 'loading' }
  | { phase: 'open'; kit: Kit; status: SaveStatus; reads: number }
  /** Deleted (here or in another tab), or never there. */
  | { phase: 'gone' }

export const TYPING_PAUSE_MS = 220

/** What a save writes, so an unchanged kit is not saved again. */
const shapeOf = (kit: Kit) =>
  JSON.stringify([kit.name, kit.description, kit.groups, kit.brand])

const withoutFiles = (kit: Kit, there: Set<string>): Kit => ({
  ...kit,
  groups: kit.groups.map((g) => ({
    ...g,
    files: g.files.filter((id) => there.has(id)),
  })),
})

export function useKitEditor(uid: number, id: string) {
  const [page, setPage] = useState<KitPage>({ phase: 'loading' })
  const m = useRef({
    kit: null as Kit | null,
    rev: 0,
    /** shapeOf what is stored. */
    stored: '',
    timer: 0,
    tail: Promise.resolve() as Promise<unknown>,
    writing: false,
    stopped: false,
    reads: 0,
    status: { kind: 'idle' } as SaveStatus,
  }).current

  const show = useCallback(
    (status?: SaveStatus) => {
      if (status) m.status = status
      if (m.kit) {
        setPage({
          phase: 'open',
          kit: m.kit,
          status: m.status,
          reads: m.reads,
        })
      }
    },
    [m]
  )

  const unsaved = useCallback(
    () => m.kit != null && shapeOf(m.kit) !== m.stored,
    [m]
  )

  const read = useCallback(async () => {
    const before = m.kit
    const record = await loadKit(uid, id).catch(() => null)
    if (!record) {
      m.kit = null
      setPage({ phase: 'gone' })
      return
    }
    if (m.kit !== before) {
      // Changed here while it was read: kept, and saving stops (L-08).
      m.stopped = true
      show({ kind: 'conflict' })
      return
    }
    window.clearTimeout(m.timer)
    m.kit = record.kit
    m.rev = record.rev
    m.stored = shapeOf(record.kit)
    m.stopped = false
    m.reads += 1
    show({ kind: 'idle' })
  }, [uid, id, m, show])

  /** One save of what the page has now; a deleted file is taken out once and tried again. */
  const write = useCallback(async () => {
    for (let tries = 0; tries < 2; tries++) {
      const kit = m.kit
      if (m.stopped || !kit) return
      const shape = shapeOf(kit)
      if (shape === m.stored) {
        if (m.status.kind === 'saving') show({ kind: 'saved' })
        return
      }
      show({ kind: 'saving' })
      let saved: KitSaved
      try {
        saved = await saveKit(uid, kit, m.rev)
      } catch (error) {
        show({ kind: 'failed', quota: isQuotaError(error) })
        return
      }
      if (saved.ok) {
        m.rev = saved.rev
        m.stored = shape
        show({ kind: unsaved() ? 'saving' : 'saved' })
        if (kit.kind === 'brand' && readNotes(uid)?.activeBrand === kit.id) {
          // The planner's copy; written again on the next save if this fails.
          await publishBrand(uid).catch(() => undefined)
        }
        return
      }
      if (saved.why === 'changed') {
        // The status line beside the name says so and offers 载入最新内容.
        m.stopped = true
        show({ kind: 'conflict' })
        return
      }
      if (saved.why === 'deleted') {
        m.stopped = true
        m.kit = null
        setPage({ phase: 'gone' })
        return
      }
      // file-gone: a file this page added was deleted in another tab.
      toast.warning(
        t('The file was deleted in another window and was not added')
      )
      const there = new Set((await loadFiles(uid)).map((f) => f.id))
      m.kit = withoutFiles(m.kit ?? kit, there)
      show()
    }
  }, [uid, m, show, unsaved])

  /** Saves now (after the save under way); true when everything is stored. */
  const save = useCallback((): Promise<boolean> => {
    window.clearTimeout(m.timer)
    m.timer = 0
    const run = m.tail.then(async () => {
      m.writing = true
      try {
        await write()
      } finally {
        m.writing = false
      }
    })
    m.tail = run.catch(() => undefined)
    return run.then(
      () => !m.stopped && !unsaved(),
      () => false
    )
  }, [m, write, unsaved])

  /** Changes the kit; typing saves after a pause, anything else at once. */
  const edit = useCallback(
    (change: (kit: Kit) => Kit, when: 'typing' | 'now' = 'now') => {
      if (!m.kit) return
      m.kit = change(m.kit)
      if (m.stopped) {
        show()
        return
      }
      if (!unsaved()) {
        show()
        return
      }
      show({ kind: 'saving' })
      window.clearTimeout(m.timer)
      if (when === 'typing') {
        m.timer = window.setTimeout(() => void save(), TYPING_PAUSE_MS)
      } else {
        void save()
      }
    },
    [m, show, save, unsaved]
  )

  useEffect(() => {
    void read()
  }, [read])

  // Another tab saved or deleted this kit.
  useEffect(
    () =>
      onKitNews((news) => {
        if (news.uid !== uid || news.id !== id) return
        if (unsaved() || m.writing) return
        if (news.rev === null || news.rev > m.rev) void read()
      }),
    [uid, id, m, read, unsaved]
  )

  // Closing the page with a change not stored asks first (L-07).
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!unsaved() && !m.writing) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [m, unsaved])

  // Leaving within the site: what waits for the pause is saved now.
  useEffect(
    () => () => {
      if (m.timer) void save()
    },
    [m, save]
  )

  return { page, edit, save, reload: read }
}

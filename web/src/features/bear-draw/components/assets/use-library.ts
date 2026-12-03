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
import { useCallback, useEffect, useState } from 'react'

import { readNotes, reconcile } from '../../lib/assets/brand-sync'
import { notesKey } from '../../lib/assets/brand-watch'
import { loadFiles } from '../../lib/assets/files'
import { loadKits, onKitNews } from '../../lib/assets/kits'
import type { KitRecord, LibraryFile } from '../../lib/assets/types'

/** 我的素材 as the page shows it; null while it is first read. */
export type Library = {
  kits: KitRecord[]
  files: LibraryFile[]
  /** The brand kit the planner uses. */
  activeBrand: string | null
}

/**
 * This user's kits and files, read again whenever another tab saves or
 * deletes a kit, or makes another brand kit active. The brand kit key is
 * taken in first (reconcile), so a brand kit from before 我的素材 is there.
 */
export function useLibrary(uid: number) {
  const [library, setLibrary] = useState<Library | null>(null)
  const [failed, setFailed] = useState(false)

  const reload = useCallback(async () => {
    try {
      const [kits, files] = await Promise.all([loadKits(uid), loadFiles(uid)])
      setLibrary({
        kits,
        files,
        activeBrand: readNotes(uid)?.activeBrand ?? null,
      })
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [uid])

  useEffect(() => {
    let live = true
    setLibrary(null)
    void reconcile(uid)
      .catch(() => {
        // The brand kit is taken in again on the next visit.
      })
      .then(() => {
        if (live) void reload()
      })
    const stopNews = onKitNews((news) => {
      if (news.uid === uid) void reload()
    })
    const onStorage = (e: StorageEvent) => {
      if (e.key === notesKey(uid)) void reload()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      live = false
      stopNews()
      window.removeEventListener('storage', onStorage)
    }
  }, [uid, reload])

  return { library, failed, reload }
}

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
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { MAX_REFS } from '../../constants'
import { SKIPPED_PICTURES_TEXT, storeFailedText } from '../../lib/attachments'
import { storeAttachments } from '../../lib/engine'
import type { Attachment } from '../../types'

export const isImageFile = (f: File) => f.type.startsWith('image/')

const NONE: Attachment[] = []

/**
 * The pictures attached to the message being written (starting from
 * `initial`): uploaded, pasted, dropped or taken from the canvas. At most
 * MAX_REFS; a toast says so.
 */
export function useAttachments(initial: Attachment[] = NONE) {
  const { t } = useTranslation()
  const [refs, setRefs] = useState<Attachment[]>(initial)
  /** Pictures still being stored or copied in: the message waits for them. */
  const [coming, setComing] = useState(0)
  // the latest list, also between a store call and its answer
  const latest = useRef<Attachment[]>(initial)

  const set = useCallback((next: Attachment[]) => {
    latest.current = next
    setRefs(next)
  }, [])

  const tooMany = useCallback(() => {
    toast(t('Up to {{count}} pictures per message', { count: MAX_REFS }))
  }, [t])

  /**
   * Adds pictures; ones already attached are skipped (they are there, so
   * that counts as added). False, with a toast, when none fit.
   */
  const add = useCallback(
    (list: Attachment[]): boolean => {
      // a picture circled again: its new red-circle copy replaces the old one
      const again = new Set(
        list.filter((a) => a.marked && a.nodeId).map((a) => a.nodeId)
      )
      const cur = latest.current.filter(
        (r) => !(r.marked && again.has(r.nodeId))
      )
      const fresh = list.filter((a) => !cur.some((r) => r.id === a.id))
      if (!fresh.length) return true
      const room = MAX_REFS - cur.length
      if (fresh.length > room) tooMany()
      if (room <= 0) return false
      set([...cur, ...fresh.slice(0, room)])
      return true
    },
    [set, tooMany]
  )

  /** Stores picked, pasted or dropped files and attaches them. */
  const addFiles = useCallback(
    async (files: File[]) => {
      const pictures = files.filter(isImageFile)
      if (!pictures.length) {
        if (files.length) toast(t('Only pictures can be added here'))
        return
      }
      const room = MAX_REFS - latest.current.length
      if (room <= 0) {
        tooMany()
        return
      }
      if (pictures.length > room) tooMany()
      const tried = pictures.slice(0, room)
      let stored: Attachment[]
      setComing((n) => n + tried.length)
      try {
        stored = await storeAttachments(tried)
      } catch (error) {
        toast.error(t(storeFailedText(error)))
        return
      } finally {
        setComing((n) => n - tried.length)
      }
      if (stored.length < tried.length) toast(t(SKIPPED_PICTURES_TEXT))
      add(stored)
    },
    [add, t, tooMany]
  )

  /** Attaches what `copy` gives once it is done; `count` pictures wait meanwhile. */
  const addWhenCopied = useCallback(
    async (count: number, copy: () => Promise<Attachment[]>) => {
      setComing((n) => n + count)
      try {
        add(await copy())
      } finally {
        setComing((n) => n - count)
      }
    },
    [add]
  )

  const remove = useCallback(
    (id: string) => set(latest.current.filter((r) => r.id !== id)),
    [set]
  )

  const clear = useCallback(() => set([]), [set])

  return useMemo(
    () => ({ refs, coming, add, addFiles, addWhenCopied, remove, clear }),
    [refs, coming, add, addFiles, addWhenCopied, remove, clear]
  )
}

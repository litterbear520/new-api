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
import { useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import type { LibraryFile } from '../../lib/assets/types'
import { SKIPPED_PICTURES_TEXT, storeFailedText } from '../../lib/attachments'
import { goneRefs } from '../../lib/composer-draft'
import { storeAttachments } from '../../lib/engine'
import {
  readStartDraft,
  type StartDraft,
  writeStartDraft,
} from '../../lib/start-draft'
import type { Attachment } from '../../types'
import { isImageFile } from '../composer/use-attachments'
import { missing, type StartField, type StartSpec, toStart } from './start-spec'

type UploadDef = Extract<StartField, { kind: 'upload' }>
type ChoiceDef = Extract<StartField, { kind: 'choice' }>

/**
 * A 开始制作 form's state: its answers (kept as a draft per idea or skill),
 * the pictures still being stored, and sending it (startProject, then the
 * new project). Its fields are drawn by StartForm; the page around it
 * places the buttons that send it.
 */
export function useStartForm(spec: StartSpec) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const uid = useBearDrawStore((s) => s.uid)
  const { source } = spec
  const [draft, setDraft] = useState(() => readStartDraft(uid, source))
  // the latest answers, also between a picture's store call and its answer
  const latest = useRef(draft)
  /** Sending: the form is read-only and its window stays open. */
  const [busy, setBusy] = useState(false)
  /** Pictures still being stored: it waits for them. */
  const [coming, setComing] = useState(0)

  const update = useCallback(
    (fn: (d: StartDraft) => StartDraft) => {
      const next = fn(latest.current)
      latest.current = next
      setDraft(next)
      writeStartDraft(uid, source, next)
    },
    [uid, source]
  )

  // the kept form's pictures deleted since (here or in 我的素材): out, told once
  useEffect(() => {
    if (!latest.current.files.length) return
    let on = true
    void goneRefs(latest.current.files, null).then((gone) => {
      if (!on || !gone.length) return
      update((d) => ({
        ...d,
        files: d.files.filter((f) => !gone.includes(f.id)),
      }))
      toast(t('Some pictures are no longer in this browser'))
    })
    return () => {
      on = false
    }
  }, [update, t])

  const setValue = useCallback(
    (key: string, value: string) =>
      update((d) => ({ ...d, values: { ...d.values, [key]: value } })),
    [update]
  )

  const pick = useCallback(
    (field: ChoiceDef, option: string) =>
      update((d) => {
        const was = d.picks[field.key] ?? []
        let now: string[]
        if (was.includes(option)) now = was.filter((o) => o !== option)
        else now = field.multi ? [...was, option] : [option]
        return { ...d, picks: { ...d.picks, [field.key]: now } }
      }),
    [update]
  )

  /** Ticks or unticks a deliverable; the last one stays ticked. */
  const tick = useCallback(
    (key: string) =>
      update((d) => {
        const all = spec.deliverables.map((x) => x.key)
        const was = d.deliverables ?? all
        if (was.includes(key) && was.length === 1) return d
        const set = was.includes(key)
          ? was.filter((k) => k !== key)
          : [...was, key]
        const now = all.filter((k) => set.includes(k))
        if (now.length === all.length) {
          const rest = { ...d }
          delete rest.deliverables
          return rest
        }
        return { ...d, deliverables: now }
      }),
    [update, spec.deliverables]
  )

  const tooMany = useCallback(
    (max: number) => toast(t('At most {{count}} pictures', { count: max })),
    [t]
  )

  const addPictures = useCallback(
    (field: UploadDef, list: Attachment[]) => {
      const room = field.max - latest.current.files.length
      const fresh = list.filter(
        (a) => !latest.current.files.some((f) => f.id === a.id)
      )
      if (fresh.length > room) tooMany(field.max)
      if (room <= 0 || !fresh.length) return
      update((d) => ({ ...d, files: [...d.files, ...fresh.slice(0, room)] }))
    },
    [update, tooMany]
  )

  /** Stores picked, dropped or pasted files, then adds them. */
  const addFiles = useCallback(
    async (field: UploadDef, files: File[]) => {
      if (busy) return
      const pictures = files.filter(isImageFile)
      if (!pictures.length) {
        if (files.length) toast(t('Only pictures can be added here'))
        return
      }
      const room = field.max - latest.current.files.length - coming
      if (room <= 0) {
        tooMany(field.max)
        return
      }
      if (pictures.length > room) tooMany(field.max)
      const tried = pictures.slice(0, room)
      setComing((n) => n + tried.length)
      let stored: Attachment[]
      try {
        stored = await storeAttachments(tried)
      } catch (error) {
        toast.error(t(storeFailedText(error)))
        return
      } finally {
        setComing((n) => n - tried.length)
      }
      if (stored.length < tried.length) toast(t(SKIPPED_PICTURES_TEXT))
      addPictures(field, stored)
    },
    [busy, coming, addPictures, t, tooMany]
  )

  /** Files of 我的素材: held by their library ids, copied in when sent. */
  const addLibrary = useCallback(
    (field: UploadDef, files: LibraryFile[]) =>
      addPictures(
        field,
        files.map((f) => ({
          id: f.id,
          w: f.w,
          h: f.h,
          ...(f.clear ? { clear: true } : {}),
          name: f.name,
          library: true as const,
        }))
      ),
    [addPictures]
  )

  const removeFile = useCallback(
    (id: string) => {
      if (busy) return
      update((d) => ({ ...d, files: d.files.filter((f) => f.id !== id) }))
    },
    [busy, update]
  )

  const empty = useMemo(() => missing(spec, draft), [spec, draft])
  const ready = !busy && coming === 0 && empty.length === 0

  /** Starts the project and opens it; the draft goes once it is made. */
  const submit = useCallback(
    async (more?: Parameters<typeof toStart>[2]) => {
      if (!ready) return
      setBusy(true)
      try {
        const { startProject } = await import('../../lib/start-project')
        const id = await startProject(toStart(spec, latest.current, more))
        if (id) {
          writeStartDraft(uid, source, null)
          void navigate({ to: '/draw', search: { p: id } })
          return
        }
      } catch (error) {
        toast.error(t(storeFailedText(error)))
      }
      setBusy(false)
    },
    [ready, spec, uid, source, navigate, t]
  )

  return {
    spec,
    draft,
    busy,
    coming,
    /** The required fields still empty. */
    missing: empty,
    /** Everything required is there and nothing is on its way. */
    ready,
    setValue,
    pick,
    tick,
    addFiles,
    addLibrary,
    removeFile,
    submit,
  }
}

export type StartFormState = ReturnType<typeof useStartForm>

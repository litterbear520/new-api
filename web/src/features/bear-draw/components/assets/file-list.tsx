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
import type { TFunction } from 'i18next'
import {
  ChevronRight,
  Download,
  FileImage,
  FolderPlus,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { useImageUrl } from '@/features/draw/hooks/use-image-url'
import { downloadImage, fullImageBlob } from '@/features/draw/lib/images'
import { isQuotaError } from '@/features/draw/lib/storage'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { fileRows } from '../../lib/assets/derive'
import { deleteFile, PictureGone } from '../../lib/assets/files'
import { startFromFile } from '../../lib/assets/start'
import type { FileRow } from '../../lib/assets/types'
import { blocksDownloads, openSaveSheet } from '../canvas/save-sheet-state'
import { quotedNames } from './kinds'
import type { Library } from './use-library'

/*
 * 已上传和生成的文件 (L-16, L-17): the library's files, then the finished
 * pictures on the projects' canvases. Folded until opened, so no picture is
 * read before; 60 rows at a time.
 */

const PAGE = 60

type Row = {
  key: string
  /** The picture's id in the image store. */
  id: string
  name: string
  w: number
  h: number
  /** Where it is: the kits or projects that hold it. */
  where: string
  row: FileRow
}

function rowOf(
  r: FileRow,
  quoted: (names: string[]) => string,
  t: TFunction
): Row {
  if (r.where === 'library') {
    return {
      key: `l.${r.file.id}`,
      id: r.file.id,
      name: r.file.name,
      w: r.file.w,
      h: r.file.h,
      where: r.kits.length
        ? t('In {{names}}', { names: quoted(r.kits.map((k) => k.name)) })
        : t('Not in any asset'),
      row: r,
    }
  }
  const names = quoted(r.projects.map((p) => p.name))
  return {
    key: `p.${r.img.id}`,
    id: r.img.id,
    name: r.name,
    w: r.img.w,
    h: r.img.h,
    where:
      r.made === 'upload'
        ? t('Uploaded in {{names}}', { names })
        : t('Made in {{names}}', { names }),
    row: r,
  }
}

function FileThumb(props: { id: string }) {
  const url = useImageUrl(props.id, 'thumb')
  return (
    <span className='bd-as-fthumb' aria-hidden='true'>
      {url ? <img src={url} alt='' /> : <FileImage />}
    </span>
  )
}

export function FileList(props: {
  uid: number
  library: Library
  reload: () => Promise<void>
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const projects = useBearDrawStore((s) => s.projects)
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(PAGE)
  const [toDelete, setToDelete] = useState<Row | null>(null)
  const kits = props.library.kits.map((k) => k.kit)
  const quoted = (names: string[]) => quotedNames(t, i18n.language, names)
  const rows = fileRows(props.library.files, kits, projects).map((r) =>
    rowOf(r, quoted, t)
  )

  const download = (r: Row) => {
    if (blocksDownloads(navigator.userAgent)) {
      openSaveSheet([
        {
          key: r.id,
          label: r.name,
          w: r.w,
          h: r.h,
          read: () => fullImageBlob(r.id),
        },
      ])
      return
    }
    void downloadImage(r.id).catch(() => toast.error(t('Download failed')))
  }

  /** 从素材创建项目: a project with this one picture on its canvas. */
  const start = async (r: Row) => {
    try {
      const project = await startFromFile(props.uid, r.row)
      await navigate({ to: '/draw', search: { p: project.id } })
    } catch (error) {
      let text = t('The project could not be made. Try again.')
      if (error instanceof PictureGone) {
        text = t('This picture is no longer in this browser')
      } else if (isQuotaError(error)) {
        text = t('Not saved: browser storage is full')
      }
      toast.error(text)
    }
  }

  /**
   * L-17: why a file still used is not deleted here, and where to delete
   * it; null when it can go. Read off the row, so the list stays cheap.
   */
  const blocked = (r: Row): string | null => {
    if (r.row.where === 'project') {
      return t(
        '“{{file}}” is used in the project {{names}}. Delete it on that project’s canvas.',
        { file: r.name, names: quoted(r.row.projects.map((p) => p.name)) }
      )
    }
    if (!r.row.kits.length) return null
    return t(
      '“{{file}}” is still in {{names}}. Remove it from those groups first.',
      { file: r.name, names: quoted(r.row.kits.map((k) => k.name)) }
    )
  }

  const remove = async (r: Row) => {
    try {
      const done = await deleteFile(props.uid, r.id)
      if (!done.ok) {
        toast.error(
          t(
            '“{{file}}” is still in {{names}}. Remove it from those groups first.',
            { file: r.name, names: quoted(done.kits.map((k) => k.name)) }
          )
        )
      } else {
        toast(t('Deleted “{{name}}”', { name: r.name }))
      }
    } catch {
      toast.error(t('The file could not be deleted'))
    }
    await props.reload()
  }

  if (!rows.length) return null
  return (
    <details
      className='bd-as-files'
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <ChevronRight className='bd-chev' aria-hidden='true' />
        {t('Uploaded and generated files')}
        <span className='bd-as-count bd-num'>{rows.length}</span>
      </summary>
      {open && (
        <ul className='bd-as-flist'>
          {rows.slice(0, shown).map((r) => {
            const why = blocked(r)
            return (
              <li key={r.key} className='bd-as-frow' data-file={r.id}>
                <FileThumb id={r.id} />
                <span className='bd-as-fmain'>
                  <span className='bd-as-fname'>{r.name}</span>
                  <span className='bd-as-fwhere'>{r.where}</span>
                </span>
                <button
                  type='button'
                  className='bd-as-fact'
                  aria-label={t('Download “{{name}}”', { name: r.name })}
                  title={t('Download')}
                  onClick={() => download(r)}
                >
                  <Download aria-hidden='true' />
                </button>
                <button
                  type='button'
                  className='bd-as-fact'
                  aria-label={t('Create a project from “{{name}}”', {
                    name: r.name,
                  })}
                  title={t('Create a project from the asset')}
                  onClick={() => void start(r)}
                >
                  <FolderPlus aria-hidden='true' />
                </button>
                <button
                  type='button'
                  className='bd-as-fact'
                  aria-label={t('Delete file “{{name}}”', { name: r.name })}
                  title={why ?? t('Delete file')}
                  data-blocked={why ? '' : undefined}
                  onClick={() => {
                    if (why) toast.error(why)
                    else setToDelete(r)
                  }}
                >
                  <Trash2 aria-hidden='true' />
                </button>
              </li>
            )
          })}
          {rows.length > shown && (
            <li className='bd-as-fmore'>
              <button
                type='button'
                className='bd-link'
                onClick={() => setShown((n) => n + PAGE)}
              >
                {t('Show more')}
              </button>
            </li>
          )}
        </ul>
      )}
      <ConfirmDialog
        open={toDelete != null}
        onOpenChange={(o) => {
          if (!o) setToDelete(null)
        }}
        title={t('Delete file “{{name}}”?', { name: toDelete?.name ?? '' })}
        desc={t('It is removed from this browser. This cannot be undone.')}
        confirmText={t('Delete')}
        destructive
        handleConfirm={() => {
          if (toDelete) void remove(toDelete)
          setToDelete(null)
        }}
      />
    </details>
  )
}

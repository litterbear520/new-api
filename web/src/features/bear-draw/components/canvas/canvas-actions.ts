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
import type { TFunction } from 'i18next'
import { toast } from 'sonner'

import { findProject } from '@/stores/bear-draw-store'

import { saveNow } from '../../hooks/use-persistence'
import { frame, frames, images } from '../../lib/canvas-model'
import { frameContents } from '../../lib/canvas/actions'
import type { ActionPayload, CanvasApi, MarkInfo } from '../../lib/canvas/types'
import { retryPicture } from '../../lib/engine'
import {
  downloadPictures,
  downloadVector,
  pictureFiles,
  savePicture,
  shareFiles,
  sharesToPhotos,
} from '../../lib/export'
import { editScene } from '../../lib/project-edit'
import { adjustItem, removeObjects } from '../../lib/scene/ops'
import { picturesByFrame, settleScene } from '../../lib/scene/settle'
import type { ImageItem, Project } from '../../types'
import { recordStep, takeBack } from './canvas-history'
import { blocksDownloads, openSaveSheet } from './save-sheet-state'

/* What the canvas's actions do on the drawing page. */

/**
 * The set with a finished picture the chat drew last: what 「导出」 packs.
 * Frames the chat did not draw (uploads, the user's own) come after, the
 * top one first. Null: none has a finished picture yet.
 */
export function lastFinishedFrame(
  project: Pick<Project, 'scene' | 'messages'>
): string | null {
  const pictures = picturesByFrame(project.scene.items)
  const done = (id: string) =>
    pictures.get(id)?.some((n) => n.status === 'ready') ?? false
  const drawn = project.messages.flatMap((m) =>
    m.role === 'agent'
      ? m.parts.flatMap((x) => (x.type === 'progress' ? [x.groupId] : []))
      : []
  )
  const others = frames(project.scene)
    .map((f) => f.id)
    .filter((id) => !drawn.includes(id))
  const newestFirst = [...[...drawn].reverse(), ...[...others].reverse()]
  return newestFirst.find(done) ?? null
}

export type CanvasCallbacks = {
  /**
   * 接着改: the page puts "@label" into the composer, and after what is
   * typed there `text` (a picture tool's sentence, M-01 … M-07).
   */
  onEdit: (nodeIds: string[], text?: string) => void
  /**
   * 完成圈选: the picture with the marks drawn on (PNG), and the
   * marks with their numbers and notes (for "① 换成红色").
   */
  onMarked: (nodeId: string, png: Blob, marks: MarkInfo[]) => void
  /** Dropped, pasted or picked pictures. */
  onUpload: (files: File[]) => void
  /** 导出这一组 */
  onExport: (groupId: string) => void
  /** C on the canvas: the chat, its box focused. */
  onChat?: () => void
}

export type ActionContext = {
  project: Project
  cb: CanvasCallbacks
  cv: CanvasApi
  t: TFunction
  /** Opens the file picker (上传图片). */
  pickFiles: () => void
}

type DeleteHow = 'delete' | 'delete-frame' | 'delete-frame-all'

/**
 * Deletes as one step of 撤销 (locked objects stay; frameContents says
 * what a frame takes along); when pictures or a set go, a toast offers
 * 撤销 for a few seconds (no confirmation first), which takes back that
 * delete alone, even after other steps.
 */
function removeWithUndo(x: ActionContext, p: ActionPayload, how: DeleteHow) {
  const pid = x.project.id
  const before = findProject(pid)?.scene
  const contents = frameContents(how)
  editScene(pid, (s) => settleScene(removeObjects(s, p.ids, contents)))
  const after = findProject(pid)?.scene
  if (!before || !after) return
  const step = recordStep(pid, {
    before,
    after,
    selBefore: p.ids,
    selAfter: [],
  })
  if (!step) return
  const left = new Set(images(after).map((n) => n.id))
  const gone = images(before).filter((n) => !left.has(n.id)).length
  const f = p.kind === 'frame' && p.frame ? p.frame : null
  // A set went with what it held.
  const set = !!f && contents(f) && !frame(after, f.id)
  if (!gone && !set) return
  let message = x.t('Picture deleted')
  if (set) message = x.t('Set deleted')
  else if (gone > 1) message = x.t('Pictures deleted')
  toast(message, {
    action: { label: x.t('Undo'), onClick: () => takeBack(pid, step) },
    duration: 5000,
  })
}

/**
 * Opens the share sheet with these pictures; its 存储 N 张图像 saves them to
 * Photos. Reading or packing them can take long enough that Safari no longer
 * counts the tap: then a toast button shares them on its own tap. Returns
 * false when they can't be shared at all, for the caller to download them.
 */
async function offerShare(
  t: TFunction,
  files: File[],
  fallBack: () => void
): Promise<boolean> {
  const result = await shareFiles(files)
  if (result === 'unsupported' || result === 'failed') return false
  if (result !== 'blocked') return true
  toast(t('The pictures are ready'), {
    action: {
      label: t('Save to Photos'),
      onClick: () => {
        void shareFiles(files).then((again) => {
          if (again === 'unsupported' || again === 'failed') fallBack()
        })
      },
    },
    duration: 15000,
  })
  return true
}

/** Several pictures on a phone or tablet: the share sheet, else the ZIP. */
async function shareToPhotos(x: ActionContext, pictures: ImageItem[]) {
  const failed = () => x.cv.toast(x.t('Download failed'))
  const fallBack = () =>
    downloadPictures(pictures)
      .then((n) => {
        if (n) failed()
      })
      .catch(failed)
  const files = await pictureFiles(pictures).catch(() => [])
  if (!files.length) {
    failed()
    return
  }
  if (!(await offerShare(x.t, files, () => void fallBack()))) {
    await fallBack()
    return
  }
  if (files.length < pictures.length) failed()
}

/**
 * One picture as itself, several as one ZIP (on a phone or tablet: the share
 * sheet, to save them to Photos); WeChat and QQ: long press. Each as it
 * looks on the canvas (export.ts downloadPictures).
 */
function download(x: ActionContext, p: ActionPayload) {
  const ready = p.images.filter((n) => n.status === 'ready' && n.img)
  if (!ready.length) return
  if (blocksDownloads(navigator.userAgent)) {
    openSaveSheet(ready.map(savePicture))
    return
  }
  if (ready.length > 1 && sharesToPhotos()) {
    void shareToPhotos(x, ready)
    return
  }
  const failed = () => x.cv.toast(x.t('Download failed'))
  downloadPictures(ready)
    .then((n) => {
      if (n) failed()
    })
    .catch(failed)
}

function rename(projectId: string, frameId: string, title: string) {
  const before = findProject(projectId)?.scene
  editScene(projectId, (s) => adjustItem(s, frameId, { title }))
  const after = findProject(projectId)?.scene
  const sel = [frameId]
  if (before && after) {
    recordStep(projectId, { before, after, selBefore: sel, selAfter: sel })
  }
}

/** Returns false when the page handled it (the canvas then does nothing). */
export function runCanvasAction(
  x: ActionContext,
  id: string,
  p: ActionPayload
): boolean | void {
  const pid = x.project.id
  switch (id) {
    case 'edit':
      if (p.image) x.cb.onEdit([p.image.id], p.prompt)
      return false
    case 'cite':
      x.cb.onEdit(p.images.filter((n) => n.status === 'ready').map((n) => n.id))
      return false
    case 'mark-done':
      if (p.image && p.png) {
        x.cb.onMarked(p.image.id, p.png, p.marks ?? [])
      }
      return false
    case 'export': {
      const gid = p.frame?.id ?? p.ids[0]
      if (gid) x.cb.onExport(gid)
      return false
    }
    case 'export-latest': {
      // ⌘E and the tool bar: the export the pane's 导出 makes, once a set
      // has a finished picture (the button is off until then).
      const gid = lastFinishedFrame(x.project)
      if (gid) x.cb.onExport(gid)
      return false
    }
    case 'save':
      saveNow(pid)
      return false
    case 'chat':
      x.cb.onChat?.()
      return false
    case 'retry':
      for (const nid of p.ids) retryPicture(pid, nid)
      return false
    case 'delete':
    case 'delete-frame':
    case 'delete-frame-all':
      removeWithUndo(x, p, id)
      return false
    case 'download':
      download(x, p)
      return false
    case 'save-svg':
      if (p.svg) {
        const title = x.project.title || x.t('Untitled project')
        downloadVector(p.svg, title, x.t('vector'))
      }
      return false
    case 'upload':
      x.pickFiles()
      return false
    case 'drop-files':
      if (p.files?.length) x.cb.onUpload(p.files)
      return false
    case 'rename':
      if (p.frame && p.title) rename(pid, p.frame.id, p.title)
      return false
    default:
      return
  }
}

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
import { toast } from 'sonner'

import { copyImage } from '@/features/draw/lib/storage'
import { newId, useBearDrawStore } from '@/stores/bear-draw-store'

import type { Attachment, ImageRef, KitKind, Project, Scene } from '../../types'
import { storeFailedText } from '../attachments'
import { addFrame, addImageAt, type NewImage } from '../canvas-model'
import { createProject } from '../engine'
import { adoptedId, shownName } from './derive'
import { loadFiles, PictureGone, takeOut } from './files'
import { loadKit } from './kits'
import type { FileRow, LibraryFile } from './types'

/*
 * 我的素材 going into projects: a new project from a kit or one file
 * (L-15, C-86), files put on a canvas (C-55) or sent with a message
 * (L-21). Every picture goes out as a copy (takeOut): no project ever
 * holds a library id.
 */

/** A file's name on the canvas: without its extension, as uploads are. */
const labelOf = (name: string) =>
  name.replace(/\.\w+$/, '').slice(0, 14) || t('Picture')

const pictureOf = (img: ImageRef, name: string): NewImage => ({
  id: newId('n'),
  status: 'ready',
  img,
  natural: { w: img.w, h: img.h },
  label: labelOf(name),
  meta: { upload: true },
})

export type Adopted = { file: LibraryFile; img: ImageRef }

/**
 * Copies of `files` for project `projectId`, in order, each file once (a
 * file copied before gets the same copy). Files whose picture is gone are
 * left out; a full browser throws.
 */
export async function adoptFiles(
  uid: number,
  files: readonly LibraryFile[],
  projectId: string
): Promise<Adopted[]> {
  const out: Adopted[] = []
  const seen = new Set<string>()
  for (const file of files) {
    if (seen.has(file.id)) continue
    seen.add(file.id)
    try {
      out.push({ file, img: await takeOut(uid, file, projectId) })
    } catch (error) {
      if (!(error instanceof PictureGone)) throw error
    }
  }
  return out
}

type Start = {
  kind: KitKind
  name: string
  description: string
  /** The pictures, as copies already made for project `id`. */
  pictures: { img: ImageRef; name: string }[]
  id: string
}

/** A project whose canvas has the pictures in one frame named `name`; chat only. */
function startWith(s: Start): Project {
  const empty: Scene = { v: 2, background: null, items: [] }
  const frame = newId('g')
  const scene = s.pictures.length
    ? addFrame(
        empty,
        { id: frame, title: s.name },
        s.pictures.map((p) => pictureOf(p.img, p.name))
      )
    : empty
  return createProject(s.name, {
    id: s.id,
    scene,
    assetNote: {
      kind: s.kind,
      name: s.name,
      description: s.description,
      ...(s.pictures.length ? { frame } : {}),
    },
  })
}

/**
 * 使用此素材创建项目 (L-15, C-86): a new project named after the kit, its
 * files in a frame on the canvas, group by group, each once. The chat
 * gets no message and nothing is asked of a model: the kit reaches the
 * planner through the project's note (assetNote). Null when the kit is
 * gone. Copies made before a failure are left to the sweep.
 */
export async function startFromKit(
  uid: number,
  kitId: string
): Promise<Project | null> {
  const record = await loadKit(uid, kitId)
  if (!record) return null
  const kit = record.kit
  const byId = new Map((await loadFiles(uid)).map((f) => [f.id, f]))
  const files = kit.groups.flatMap((g) =>
    g.files.flatMap((id) => byId.get(id) ?? [])
  )
  const id = newId('p')
  const copies = await adoptFiles(uid, files, id)
  return startWith({
    id,
    kind: kit.kind,
    name: shownName(kit),
    description: kit.description,
    pictures: copies.map((c) => ({ img: c.img, name: c.file.name })),
  })
}

/**
 * 从素材创建项目 on a row of 已上传和生成的文件: a project with this one
 * picture. A project's picture is copied too (another tab that deletes
 * its project would take a shared one with it). Throws PictureGone.
 */
export async function startFromFile(
  uid: number,
  row: FileRow
): Promise<Project> {
  const id = newId('p')
  let img: ImageRef
  let name: string
  if (row.where === 'library') {
    img = await takeOut(uid, row.file, id)
    name = row.file.name
  } else {
    const copy = adoptedId(row.img.id, id)
    if (!(await copyImage(uid, row.img.id, copy))) throw new PictureGone()
    img = { ...row.img, id: copy }
    name = row.name
  }
  return startWith({
    id,
    kind: 'custom',
    name: labelOf(name),
    description: '',
    pictures: [{ img, name }],
  })
}

/**
 * The home page's message as its project gets it: files of 我的素材 the
 * composer held by their library ids are copied into `projectId`. `lost`
 * counts the ones whose picture is gone.
 */
export async function adoptRefs(
  uid: number,
  refs: readonly Attachment[],
  projectId: string
): Promise<{ refs: Attachment[]; lost: number }> {
  const out: Attachment[] = []
  let lost = 0
  for (const r of refs) {
    if (!r.library) {
      out.push(r)
      continue
    }
    try {
      const img = await takeOut(uid, r, projectId)
      out.push({ ...img, ...(r.name ? { name: r.name } : {}) })
    } catch (error) {
      if (!(error instanceof PictureGone)) throw error
      lost++
    }
  }
  return { refs: out, lost }
}

/**
 * adoptRefs for this account, telling the user about pictures that are
 * gone. Null, told, when they could not be copied (full storage).
 */
export async function ownRefs(
  refs: readonly Attachment[],
  projectId: string
): Promise<Attachment[] | null> {
  if (!refs.some((r) => r.library)) return [...refs]
  const uid = useBearDrawStore.getState().uid
  if (uid == null) return refs.filter((r) => !r.library)
  try {
    const own = await adoptRefs(uid, refs, projectId)
    if (own.lost) toast(t('Some pictures are no longer in this browser'))
    return own.refs
  } catch (error) {
    toast.error(t(storeFailedText(error)))
    return null
  }
}

/** Files copied out (adoptFiles) as new pictures, named after their files. */
export const picturesOf = (adopted: readonly Adopted[]): NewImage[] =>
  adopted.map((a) => pictureOf(a.img, a.file.name))

/**
 * Pictures put on the canvas from 我的素材: each on its own, side by side in
 * a row centred on `at` (the middle of the view), `width` wide, as the
 * 图像生成器 puts its picture. Past MAX_ITEMS the rest are left out.
 */
export function placeAt(
  scene: Scene,
  pictures: readonly NewImage[],
  at: { x: number; y: number },
  width: number
): Scene {
  const step = width + Math.round(width / 12)
  const first = at.x - ((pictures.length - 1) * step) / 2
  return pictures.reduce(
    (next, it, i) =>
      addImageAt(next, it, { x: first + i * step, y: at.y }, width),
    scene
  )
}

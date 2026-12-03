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

import type { BrandKit, ImageRef, Project } from '../../types'
import { images } from '../canvas-model'
import {
  BRAND_NOTES_MAX,
  type FileRow,
  type Kit,
  type LibraryFile,
} from './types'

/*
 * Values worked out from kits, files and projects, never stored.
 */

/**
 * The placeholder that keeps a library file's picture from older builds'
 * sweep, which spares every id localStorage mentions, key names included.
 */
export const assetKey = (uid: number, id: string) =>
  `bear-draw.asset.${uid}.${id}`

/** A 53-bit hash of `s` (cyrb53). */
function hash(s: string, seed: number): number {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

/** A short hash of `s` (two cyrb53s, about 100 bits). */
export function hashText(s: string): string {
  return `${hash(s, 1).toString(36)}${hash(s, 2).toString(36)}`
}

/**
 * The id of library file `fileId`'s copy in project `projectId`: the same
 * in every tab, and never containing `fileId`, so no project ever mentions
 * a library id.
 */
export function adoptedId(fileId: string, projectId: string): string {
  return `ac${hashText(`${fileId}\n${projectId}`)}`
}

/** The name a kit shows: as typed, or 未命名. */
export function shownName(kit: Kit): string {
  return kit.name.trim() || t('Untitled')
}

/** A kit's cover: the first file, group by group, that is still there. */
export function coverOf(kit: Kit, files: LibraryFile[]): LibraryFile | null {
  const byId = new Map(files.map((f) => [f.id, f]))
  for (const g of kit.groups) {
    for (const id of g.files) {
      const f = byId.get(id)
      if (f) return f
    }
  }
  return null
}

const kitsWith = (id: string, kits: Kit[]) =>
  kits
    .filter((k) => k.groups.some((g) => g.files.includes(id)))
    .map((k) => ({ id: k.id, name: shownName(k) }))

/**
 * 已上传和生成的文件: the library's files, newest first, then the finished
 * pictures on the projects' canvases, each picture once.
 */
export function fileRows(
  files: LibraryFile[],
  kits: Kit[],
  projects: Project[]
): FileRow[] {
  const rows: FileRow[] = [...files]
    .sort((a, b) => b.at - a.at)
    .map((file) => ({ where: 'library', file, kits: kitsWith(file.id, kits) }))
  const seen = new Map<string, Extract<FileRow, { where: 'project' }>>()
  for (const p of projects) {
    for (const it of images(p.scene)) {
      if (!it.img || it.status !== 'ready') continue
      const row = seen.get(it.img.id)
      if (row) {
        if (!row.projects.some((x) => x.id === p.id)) {
          row.projects.push({ id: p.id, name: p.title })
        }
        continue
      }
      const next = {
        where: 'project' as const,
        img: it.img,
        name: it.label,
        made: it.meta.upload ? ('upload' as const) : ('drawn' as const),
        projects: [{ id: p.id, name: p.title }],
      }
      seen.set(it.img.id, next)
      rows.push(next)
    }
  }
  return rows
}

/**
 * The brand kit as the planner and older builds read it
 * (`bear-draw.brand.<uid>`): `logoCopy` is a copy of its first logo.
 */
export function projectionOf(kit: Kit, logoCopy: ImageRef | null): BrandKit {
  return {
    name: shownName(kit),
    colors: kit.brand?.colors ?? [],
    fonts: kit.brand?.fonts ?? '',
    tone: '',
    points: [],
    notes: kit.description.slice(0, BRAND_NOTES_MAX),
    logo: logoCopy,
  }
}

/** The placeholder keys `files` should have and `has` does not. */
export function missingKeys(
  uid: number,
  files: LibraryFile[],
  has: (key: string) => boolean
): string[] {
  return files.map((f) => assetKey(uid, f.id)).filter((key) => !has(key))
}

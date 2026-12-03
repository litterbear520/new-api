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
import type { BrandKit, ImageRef, KitKind } from '../../types'

/*
 * 我的素材: kits (brand, character, product, custom) holding files of their
 * own. Kits and file details live in IndexedDB `xiaoxiong-assets`; the
 * pictures in the image store everything else uses, under ids that never
 * leave the library (files.ts).
 */

export type { KitKind }

/** What a group is for in the code; renaming it changes nothing. */
export type GroupRole = 'logo' | 'color' | 'font' | 'main' | 'reference'

export type KitGroup = {
  /** Made with the kit, never changed. */
  id: string
  role: GroupRole
  /** 1 to GROUP_NAME_MAX characters; an empty name is not saved. */
  name: string
  /** LibraryFile ids in the order shown, each once. */
  files: string[]
}

export type Kit = {
  id: string
  kind: KitKind
  /** As typed; an empty one shows as 未命名 (shownName). */
  name: string
  description: string
  groups: KitGroup[]
  /** Brand kits only: what the planner needs as words. */
  brand?: { colors: string[]; fonts: string }
  createdAt: number
  /** Written by every save. */
  updatedAt: number
}

/** A file of the library; `id` is also its picture's id in the image store. */
export type LibraryFile = {
  id: string
  /** The file's name; a canvas picture's layer name. */
  name: string
  type: string
  bytes: number
  w: number
  h: number
  /** Has see-through pixels. */
  clear?: boolean
  /** When it came in. */
  at: number
  origin: 'upload' | 'url' | 'picture'
  /** origin 'picture': the picture it is a copy of (taking it in again reuses this file). */
  from?: string
}

/** Records as stored. */
export type StoredKit = Kit & { uid: number; rev: number }
export type StoredFile = LibraryFile & { uid: number }

/** A kit as stored, with its version. */
export type KitRecord = { kit: Kit; rev: number }

/** A row of 已上传和生成的文件: worked out, never stored. */
export type FileRow =
  | {
      where: 'library'
      file: LibraryFile
      kits: { id: string; name: string }[]
    }
  | {
      where: 'project'
      img: ImageRef
      name: string
      made: 'upload' | 'drawn'
      projects: { id: string; name: string }[]
    }

/** localStorage `bear-draw.assets.<uid>`: the library's three small values. */
export type AssetNotes = {
  v: 1
  /** The brand kit the planner uses. */
  activeBrand: string | null
  /** What was last written to `bear-draw.brand.<uid>`, as it was. */
  sent: BrandKit | null
  /** The library file `sent.logo` stands for. */
  logoOf: string | null
}

export const NAME_MAX = 160
export const DESCRIPTION_MAX = 16_000
export const GROUP_NAME_MAX = 120
export const GROUPS_MAX = 24
/** The most of a brand kit's description the planner gets. */
export const BRAND_NOTES_MAX = 4000
export const FILE_MAX_BYTES = 32 * 1024 * 1024

/** The groups a new kit gets, with their names to translate. */
export const DEFAULT_GROUPS: Record<KitKind, [GroupRole, string][]> = {
  brand: [
    ['logo', 'Brand logo'],
    ['color', 'Brand colours'],
    ['font', 'Font'],
    ['reference', 'Reference images'],
  ],
  character: [
    ['main', 'Character looks'],
    ['reference', 'Reference images'],
  ],
  product: [
    ['main', 'Product pictures'],
    ['reference', 'Reference images'],
  ],
  custom: [['reference', 'Reference images']],
}

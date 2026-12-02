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
import { canvasBlob } from '@/features/draw/lib/images'

import type { ImageItem } from '../../types'
import { adjustedPart } from '../picture-raster'
import { WHOLE } from '../scene/look'

/*
 * What the canvas shows of a picture with 调色 (T-25, T-28): its part of
 * the file with the settings, worked out once (picture-raster.ts, in a
 * worker) at most 1200 px long and 850 000 px big, whatever the zoom, and
 * kept as an object URL the picture's <img> shows (media.ts). One entry per
 * file, crop and settings (media.ts adjustedKey), shared by the pictures
 * that show it. An entry no picture shows any more stays for a while (an
 * undo brings it back without working it out again). When a picture's file
 * leaves the canvas (the picture deleted, given another file, the project
 * closed), every entry of that file no picture shows goes at once: those
 * kept for an undo, and the preview 调色 kept when it saved. Loaded with
 * the first adjusted picture.
 */

type Entry = {
  /** The stored picture it is a part of. */
  file: string
  /** Pictures showing it now. */
  users: number
  url: Promise<string | null>
  /** The URL once made, to let it go. */
  made: string | null
}

const entries = new Map<string, Entry>()
/** Entries no picture shows, the oldest first. */
const unused: string[] = []
const KEEP_UNUSED = 8

function entry(
  key: string,
  file: string,
  make: () => Promise<Blob | null>
): Entry {
  const e: Entry = { file, users: 0, url: Promise.resolve(null), made: null }
  e.url = make()
    .then((blob) => {
      if (!blob || entries.get(key) !== e) return null
      e.made = URL.createObjectURL(blob)
      return e.made
    })
    .catch(() => null)
  entries.set(key, e)
  return e
}

function drop(key: string) {
  const e = entries.get(key)
  if (!e || e.users > 0) return
  entries.delete(key)
  const at = unused.indexOf(key)
  if (at >= 0) unused.splice(at, 1)
  if (e.made) URL.revokeObjectURL(e.made)
  else void e.url.then((url) => url && URL.revokeObjectURL(url))
}

function park(key: string) {
  if (!unused.includes(key)) unused.push(key)
  while (unused.length > KEEP_UNUSED) drop(unused[0])
}

/** The picture's part of its full file (an object URL) with its 调色. */
async function partOf(
  it: ImageItem,
  file: () => Promise<string | null>
): Promise<Blob | null> {
  const url = await file()
  if (!url || !it.adjustments) return null
  const canvas = await adjustedPart(url, it.crop ?? WHOLE, it.adjustments)
  try {
    return await canvasBlob(canvas, 'image/png')
  } finally {
    canvas.width = 0
  }
}

/**
 * The URL of the adjusted part for `key` (media.ts adjustedKey), worked
 * out from the picture `it` and its full file unless it is kept already.
 * Every call is one more picture showing it: release it once that picture
 * shows something else.
 */
export function useAdjusted(
  key: string,
  it: ImageItem,
  file: () => Promise<string | null>
): Promise<string | null> {
  const e =
    entries.get(key) ?? entry(key, it.img?.id ?? '', () => partOf(it, file))
  e.users++
  const at = unused.indexOf(key)
  if (at >= 0) unused.splice(at, 1)
  return e.url
}

/** A picture no longer shows `key`. */
export function releaseAdjusted(key: string) {
  const e = entries.get(key)
  if (!e) return
  e.users = Math.max(0, e.users - 1)
  if (e.users === 0) park(key)
}

/**
 * A picture's file left the canvas (the picture was deleted or got another
 * file, or the canvas closed): every entry of that file no picture shows
 * goes now.
 */
export function releaseFile(file: string) {
  // Deleting from a Map while going through it is safe.
  for (const [k, x] of entries) if (x.file === file) drop(k)
}

/**
 * 调色's preview already drew the pixels for `key` (the same size and
 * settings): kept, so that the picture shows them without working them
 * out again once the settings are saved.
 */
export function keepPreview(
  key: string,
  file: string,
  canvas: HTMLCanvasElement
) {
  if (entries.has(key)) return
  entry(key, file, () => canvasBlob(canvas, 'image/png'))
  park(key)
}

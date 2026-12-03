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
import {
  canvasBlob,
  downloadImage,
  fullImageBlob,
  stamp,
} from '@/features/draw/lib/images'

import type { SavePicture } from '../components/canvas/save-sheet-state'
import type { ImageItem, Project, Scene } from '../types'
import { frame, packableSets } from './canvas-model'
import type { Limits } from './raster-plan'
import { isEdited, pictureLook } from './scene/look'
import { rotatedBox } from './scene/rotation'
import { makeZip, type ZipFile } from './zip'

/*
 * 「下载」/「打包下载」: a frame's finished pictures (one as itself, several
 * as one ZIP), each cut to its
 * delivery size (800×800 for a Taobao main picture) and named by platform
 * and use, ready to upload.
 */

/** A file's name when nothing names it (a frame, a project). */
export const FALLBACK_NAME = '小熊画图'
const JPEG_QUALITY = 0.92

/** A delivery size such as 800×800 (also 800x800); null for 750 宽 etc. */
export function parseSize(
  size: string | undefined
): { w: number; h: number } | null {
  const m = /^\s*(\d{2,5})\s*[×xX*]\s*(\d{2,5})\s*$/.exec(size ?? '')
  if (!m) return null
  const w = Number(m[1])
  const h = Number(m[2])
  if (Math.min(w, h) < 16 || Math.max(w, h) > 8192) return null
  return { w, h }
}

/**
 * The part of a src picture that, scaled, covers w×h exactly and stays
 * centred (CSS object-fit: cover).
 */
export function coverCrop(
  srcW: number,
  srcH: number,
  w: number,
  h: number
): { sx: number; sy: number; sw: number; sh: number } {
  const scale = Math.max(w / srcW, h / srcH)
  const sw = Math.min(srcW, w / scale)
  const sh = Math.min(srcH, h / scale)
  return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh }
}

/** A file-name part without the characters Windows and macOS refuse. */
export function safeName(part: string, fallback = ''): string {
  const visible = [...part]
    .map((c) => (c < ' ' || c === '\u007f' ? ' ' : c))
    .join('')
  const clean = visible
    .replaceAll(/[\\/:*?"<>|]+/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .replaceAll(/^\.+|\.+$/g, '')
    .trim()
  const chars = [...clean]
  return (
    (chars.length > 60 ? chars.slice(0, 60).join('').trim() : clean) || fallback
  )
}

/** 淘宝-1-首图-800x800.jpg: platform (or frame title), number, label, size. */
export function exportFileName(opts: {
  prefix: string
  index: number
  label: string
  w: number
  h: number
  png: boolean
}): string {
  const parts = [
    safeName(opts.prefix, FALLBACK_NAME),
    String(opts.index + 1),
    safeName(opts.label),
    `${opts.w}x${opts.h}`,
  ].filter(Boolean)
  return `${parts.join('-')}.${opts.png ? 'png' : 'jpg'}`
}

async function decode(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob)
    } catch {
      // Fall through to an <img> for formats the bitmap path rejects.
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

type Rendered = { data: Uint8Array; w: number; h: number; png: boolean }

/**
 * One picture as delivered, as it looks on the canvas: cut to its size,
 * JPEG (PNG when transparent).
 */
async function render(node: ImageItem): Promise<Rendered | null> {
  const img = node.img
  if (!img) return null
  const blob = await pictureBlob(node)
  if (!blob) return null
  const png = Boolean(img.clear)
  const type = png ? 'image/png' : 'image/jpeg'
  const target = parseSize(node.meta.size)
  if (!target && blob.type === type && !isEdited(pictureLook(node))) {
    // Already the right format and size: keep the original bytes.
    return {
      data: new Uint8Array(await blob.arrayBuffer()),
      w: img.w,
      h: img.h,
      png,
    }
  }
  const src = await decode(blob)
  try {
    const w = target?.w ?? src.width
    const h = target?.h ?? src.height
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    if (!png) {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
    }
    ctx.imageSmoothingQuality = 'high'
    const c = coverCrop(src.width, src.height, w, h)
    ctx.drawImage(src, c.sx, c.sy, c.sw, c.sh, 0, 0, w, h)
    const out = await canvasBlob(canvas, type, png ? undefined : JPEG_QUALITY)
    return { data: new Uint8Array(await out.arrayBuffer()), w, h, png }
  } finally {
    if ('close' in src) src.close()
  }
}

/** Saves the file to the user's downloads as `name`. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** 矢量化's 下载 SVG (T-42): 「项目名-矢量.svg」, `suffix` in the page's language. */
export function downloadVector(svg: Blob, project: string, suffix: string) {
  download(svg, `${safeName(project, FALLBACK_NAME)}-${suffix}.svg`)
}

/** Lets the page paint and take input between two pictures of a long job. */
function yieldToMain(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } })
    .scheduler
  if (typeof s?.yield === 'function') return s.yield()
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** A set packed: its file, and how many pictures went in. */
export type PackedSet = { file: Blob; name: string; count: number }

/**
 * A set's pictures as delivered (packableSets: its finished pictures
 * shown, none when it is hidden), in frame order, and the name its ZIP
 * takes (its title, without .zip). Pictures that can't be read are left
 * out; null when none are left.
 */
async function setFiles(
  scene: Scene,
  groupId: string
): Promise<{ name: string; files: ZipFile[] } | null> {
  const group = frame(scene, groupId)
  if (!group) return null
  const prefix = group.platform || group.title || ''
  const files: ZipFile[] = []
  for (const node of packableSets(scene).get(groupId) ?? []) {
    // cropping and encoding one picture is a long task: breathe between two
    if (files.length) await yieldToMain()
    const pic = await render(node).catch(() => null)
    if (!pic) continue
    files.push({
      name: exportFileName({
        prefix,
        index: files.length,
        label: node.label,
        w: pic.w,
        h: pic.h,
        png: pic.png,
      }),
      data: pic.data,
    })
  }
  if (!files.length) return null
  return { name: safeName(group.title ?? '', FALLBACK_NAME), files }
}

/**
 * What a set packs (setFiles): one picture as itself, several as
 * `${group.title}.zip`; null when none went in.
 */
export async function packSet(
  scene: Scene,
  groupId: string
): Promise<PackedSet | null> {
  const set = await setFiles(scene, groupId)
  if (!set) return null
  const { files } = set
  if (files.length === 1) {
    // nothing to unpack for a single picture
    const one = files[0]
    const type = one.name.endsWith('.png') ? 'image/png' : 'image/jpeg'
    const file = new Blob([one.data as BlobPart], { type })
    return { file, name: one.name, count: 1 }
  }
  return { file: makeZip(files), name: `${set.name}.zip`, count: files.length }
}

/**
 * Several sets in one ZIP named after the project (`${project}.zip`), a
 * folder for each named as its own ZIP would be (packSet), numbered when
 * two would share a name: browsers block a burst of separate downloads
 * after the first. Sets with nothing in them are left out; null when none
 * is left.
 */
export async function packSets(
  scene: Scene,
  groupIds: readonly string[],
  project: string
): Promise<PackedSet | null> {
  const files: ZipFile[] = []
  const taken = new Set<string>()
  let count = 0
  for (const id of groupIds) {
    const set = await setFiles(scene, id)
    if (!set) continue
    let folder = set.name
    for (let n = 2; taken.has(folder); n++) folder = `${set.name}-${n}`
    taken.add(folder)
    count += set.files.length
    for (const f of set.files) files.push({ ...f, name: `${folder}/${f.name}` })
  }
  if (!files.length) return null
  const name = `${safeName(project, FALLBACK_NAME)}.zip`
  return { file: makeZip(files), name, count }
}

/**
 * Downloads a frame's finished pictures (packSet). Returns how many went
 * in (0: nothing downloaded).
 */
export async function exportGroup(
  project: Project,
  groupId: string
): Promise<number> {
  const set = await packSet(project.scene, groupId)
  if (!set) return 0
  download(set.file, set.name)
  return set.count
}

/** The file type part of a downloaded picture's name, as downloadImage has it. */
function pictureExt(blob: Blob): string {
  return blob.type.includes('jpeg') ? 'jpg' : 'png'
}

/**
 * The picture as it looks on the canvas: its own bytes (also when kept only
 * in memory, storage being full), or a PNG drawn from them when it was
 * cropped, adjusted, mirrored or turned there. The one way 下载, 导出这一组
 * and the long-press sheet get a picture, and the one the 图像生成器, 快捷编辑
 * and 改文字 send. With `limits`, always a PNG at most that big.
 */
export async function pictureBlob(
  it: ImageItem,
  limits?: Limits
): Promise<Blob | null> {
  if (!it.img) return null
  const file = await fullImageBlob(it.img.id)
  const look = pictureLook(it)
  if (!file || (!limits && !isEdited(look))) return file
  const { drawPicture } = await import('./picture-raster')
  return drawPicture(file, look, limits)
}

/**
 * 下载 on the canvas. One picture downloads as itself
 * (小熊画图-20261120-191224.jpg). Two or more go into one ZIP of the same
 * name, numbered in selection order (小熊画图-20261120-191224-1.jpg …):
 * browsers block a burst of separate downloads after the first. Each as it
 * looks on the canvas: original bytes, or a PNG for one cropped, mirrored
 * or turned there. Returns how many pictures could not be read.
 */
export async function downloadPictures(
  pictures: ImageItem[],
  now = new Date()
): Promise<number> {
  const one = pictures.length === 1 ? pictures[0] : null
  if (one?.img && !isEdited(pictureLook(one))) {
    await downloadImage(one.img.id)
    return 0
  }
  const base = `${FALLBACK_NAME}-${stamp(now)}`
  const blobs: Blob[] = []
  for (const it of pictures) {
    const blob = await pictureBlob(it).catch(() => null)
    if (blob) blobs.push(blob)
  }
  const failed = pictures.length - blobs.length
  if (blobs.length === 1) {
    download(blobs[0], `${base}.${pictureExt(blobs[0])}`)
  } else if (blobs.length > 1) {
    const files: ZipFile[] = []
    for (const [i, blob] of blobs.entries()) {
      files.push({
        name: `${base}-${i + 1}.${pictureExt(blob)}`,
        data: new Uint8Array(await blob.arrayBuffer()),
      })
    }
    download(makeZip(files, now), `${base}.zip`)
  }
  return failed
}

/** A finished picture for the long-press sheet: as it looks on the canvas. */
export function savePicture(it: ImageItem): SavePicture {
  const box = rotatedBox(it)
  return {
    key: it.id,
    label: it.label,
    w: box.w,
    h: box.h,
    read: () => pictureBlob(it),
  }
}

/**
 * Whether 下载 hands several pictures to the system share sheet instead of a
 * ZIP: touch devices whose browser shares files (iPhone, iPad, Android).
 * There a ZIP only reaches the Files app; the sheet's 存储 N 张图像 puts the
 * pictures in Photos.
 */
export function sharesToPhotos(): boolean {
  return (
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches
  )
}

/**
 * The pictures as files, named as in the ZIP (小熊画图-20261120-191224-1.jpg
 * …), each as it looks on the canvas. Pictures that can't be read are left
 * out.
 */
export async function pictureFiles(
  pictures: ImageItem[],
  now = new Date()
): Promise<File[]> {
  const base = `${FALLBACK_NAME}-${stamp(now)}`
  const files: File[] = []
  for (const it of pictures) {
    const blob = await pictureBlob(it).catch(() => null)
    if (!blob) continue
    const ext = pictureExt(blob)
    const type = ext === 'jpg' ? 'image/jpeg' : 'image/png'
    files.push(new File([blob], `${base}-${files.length + 1}.${ext}`, { type }))
  }
  return files
}

/**
 * shared: the sheet closed on a choice; cancelled: closed without one;
 * blocked: the browser refused because the tap was too long ago (Safari),
 * a new tap can share; unsupported or failed: no sheet, download instead.
 */
export type ShareResult =
  | 'shared'
  | 'cancelled'
  | 'blocked'
  | 'unsupported'
  | 'failed'

/** Opens the system share sheet with these files. */
export async function shareFiles(files: File[]): Promise<ShareResult> {
  if (!navigator.canShare({ files })) return 'unsupported'
  try {
    await navigator.share({ files })
    return 'shared'
  } catch (error) {
    const name = error instanceof DOMException ? error.name : ''
    if (name === 'AbortError') return 'cancelled'
    if (name === 'NotAllowedError') return 'blocked'
    return 'failed'
  }
}

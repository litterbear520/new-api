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
import type { FrameItem, ImageItem, Item, Scene } from '../types'
import { imageBox, LAY, MAX_ITEMS, placeBelow } from './scene/layout'
import { lockedIn, visibleItems } from './scene/ops'
import { rotatedBox } from './scene/rotation'
import { picturesByFrame, settleScene } from './scene/settle'

/*
 * How code outside the canvas reads and changes what is on it: pictures
 * and the frames that hold them, and the canvas's own moves of them. Every
 * function is pure; a change returns a new scene with the objects it did
 * not change kept as they were, or the scene itself when nothing changed.
 */

/** A picture to put on the canvas; its frame places it and sizes its box. */
export type NewImage = Omit<
  ImageItem,
  'kind' | 'x' | 'y' | 'w' | 'h' | 'frameId' | 'sized'
>

/** A frame to put on the canvas; it lays out its pictures itself. */
export type NewFrame = Pick<FrameItem, 'id' | 'title' | 'subtitle' | 'platform'>

const isImage = (it: Item): it is ImageItem => it.kind === 'image'
const isFrame = (it: Item): it is FrameItem => it.kind === 'frame'

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

/** Every picture, bottom to top. */
export const images = (scene: Scene): ImageItem[] => scene.items.filter(isImage)

export function image(scene: Scene, id: string): ImageItem | undefined {
  const it = scene.items.find((x) => x.id === id)
  return it?.kind === 'image' ? it : undefined
}

/** Every frame, bottom to top. */
export const frames = (scene: Scene): FrameItem[] => scene.items.filter(isFrame)

export function frame(
  scene: Scene,
  id: string | undefined
): FrameItem | undefined {
  if (id === undefined) return undefined
  const it = scene.items.find((x) => x.id === id)
  return it?.kind === 'frame' ? it : undefined
}

/**
 * The pictures in a frame, in stacking order: also those in the groups and
 * frames it holds (what the set counts, exports and packs).
 */
export const imagesIn = (scene: Scene, frameId: string): ImageItem[] =>
  picturesByFrame(scene.items).get(frameId) ?? []

/**
 * The sets that pack (套图打包, 导出这一组, the chat's 下载) and what each
 * packs: every frame shown with a finished picture shown in it, and those
 * pictures in frame order. Hidden ones, themselves or by a frame or group
 * that holds them, are left out.
 */
export function packableSets(scene: Scene): Map<string, ImageItem[]> {
  const shown = new Set(visibleItems(scene))
  const out = new Map<string, ImageItem[]>()
  for (const [id, list] of picturesByFrame(scene.items)) {
    const set = frame(scene, id)
    if (!set || !shown.has(set)) continue
    const ready = list.filter(
      (n) => shown.has(n) && n.status === 'ready' && !!n.img
    )
    if (ready.length) out.set(id, ready)
  }
  return out
}

/** The title of the frame the picture is in. */
export const frameTitle = (scene: Scene, it: ImageItem): string | undefined =>
  frame(scene, it.frameId)?.title

/* ------------------------------------------------------------------ */
/* Changing                                                            */
/* ------------------------------------------------------------------ */

/**
 * Changes one picture. Its box and its frame follow (settleScene): a new
 * pixel size (`natural`) resizes the box as the old canvas did, a box the
 * user sized keeping its width and taking the new shape.
 */
export function updateImage(
  scene: Scene,
  id: string,
  fn: (it: ImageItem) => ImageItem
): Scene {
  const was = image(scene, id)
  if (!was) return scene
  const next = fn(was)
  if (next === was) return scene
  const items = scene.items.map((it) => (it === was ? next : it))
  return settleScene({ ...scene, items })
}

/**
 * The frame's pictures in `order`: each takes one of the places in the
 * stacking order that the frame's pictures already hold, so the frame lays
 * them out in that order and nothing else moves. Pictures `order` leaves
 * out keep their turn after the ones it names.
 */
export function orderFrame(
  scene: Scene,
  frameId: string,
  order: readonly string[]
): Scene {
  const own = scene.items.filter(
    (it): it is ImageItem => it.kind === 'image' && it.frameId === frameId
  )
  const byId = new Map(own.map((it) => [it.id, it]))
  const named = order.flatMap((id) => byId.get(id) ?? [])
  const rest = own.filter((it) => !named.includes(it))
  const wanted = [...named, ...rest]
  if (wanted.every((it, i) => it === own[i])) return scene
  let k = 0
  const items = scene.items.map((it) =>
    it.kind === 'image' && it.frameId === frameId ? wanted[k++] : it
  )
  return settleScene({ ...scene, items })
}

/** A new picture in frame `f`, sized for its pixels, before the frame places it. */
function placed(it: NewImage, f: FrameItem): ImageItem {
  return {
    ...it,
    kind: 'image',
    x: f.x,
    y: f.y,
    ...imageBox(it.natural),
    frameId: f.id,
  }
}

/** What a new frame goes below, unioned as the old canvas did: frames first. */
function contentBoxes(scene: Scene) {
  const top = scene.items.filter((it) => !it.frameId)
  return [...top.filter(isFrame), ...top.filter((it) => !isFrame(it))].map(
    rotatedBox
  )
}

/** Where a new frame goes: below everything, lined up with the first frame. */
export function belowAll(scene: Scene): { x: number; y: number } {
  const first = scene.items.find((it) => isFrame(it) && !it.frameId)
  return placeBelow(contentBoxes(scene), first?.x)
}

/**
 * Adds a frame in auto layout holding new pictures where the old canvas
 * put a new set: below everything and lined up with the first frame. It
 * stacks above the frames before it and under every other object, as the
 * old canvas painted frames; its pictures go on top. An id already on the
 * canvas changes nothing.
 */
export function addFrame(
  scene: Scene,
  spec: NewFrame,
  pictures: readonly NewImage[]
): Scene {
  if (scene.items.some((it) => it.id === spec.id)) return scene
  const box: FrameItem = {
    ...spec,
    kind: 'frame',
    ...belowAll(scene),
    w: LAY.emptyW,
    h: LAY.emptyH,
    layoutMode: 'auto',
    origin: 'set',
  }
  const added = pictures.map((it) => placed(it, box))
  const items = [...scene.items]
  const under = items.findIndex((it) => !isFrame(it))
  items.splice(under < 0 ? items.length : under, 0, box)
  return settleScene({ ...scene, items: [...items, ...added] })
}

/** Adds new pictures to the end of a frame, on top. */
export function appendImages(
  scene: Scene,
  frameId: string,
  pictures: readonly NewImage[]
): Scene {
  const f = frame(scene, frameId)
  if (!f || !pictures.length) return scene
  const added = pictures.map((it) => placed(it, f))
  return settleScene({ ...scene, items: [...scene.items, ...added] })
}

/**
 * Adds a picture on its own, on top, its box centred on `at`: also over a
 * frame it stays there, out of the frame's rows (the 图像生成器's picture
 * shows where the user watched it wait; a drag puts it in). `width` sizes
 * its box as the user would (`sized`: the pixels that arrive keep it).
 * Past MAX_ITEMS, or with an id already there, nothing changes.
 */
export function addImageAt(
  scene: Scene,
  it: NewImage,
  at: { x: number; y: number },
  width?: number
): Scene {
  if (
    scene.items.length >= MAX_ITEMS ||
    scene.items.some((x) => x.id === it.id)
  ) {
    return scene
  }
  const box = imageBox(it.natural, width)
  const item: ImageItem = {
    ...it,
    kind: 'image',
    // Not rounded: the middle stays the middle of the view.
    x: at.x - box.w / 2,
    y: at.y - box.h / 2,
    ...box,
    ...(width === undefined ? {} : { sized: true }),
  }
  return settleScene({ ...scene, items: [...scene.items, item] })
}

/**
 * updateImage for a picture on its own that keeps its centre when its box
 * takes the size of pixels that arrived (the 图像生成器's picture stays
 * where it waited).
 */
export function updateImageCentred(
  scene: Scene,
  id: string,
  fn: (it: ImageItem) => ImageItem
): Scene {
  const was = image(scene, id)
  const next = updateImage(scene, id, fn)
  const now = next === scene ? undefined : image(next, id)
  if (!was || !now || now.frameId !== undefined) return next
  const dx = (was.w - now.w) / 2
  const dy = (was.h - now.h) / 2
  if (!dx && !dy) return next
  const moved = { ...now, x: now.x + dx, y: now.y + dy }
  return { ...next, items: next.items.map((x) => (x === now ? moved : x)) }
}

/**
 * Removes a picture. Its frame stays, even when it is left empty, lays out
 * again and counts one picture fewer.
 */
export function deleteImage(scene: Scene, id: string): Scene {
  const it = image(scene, id)
  if (!it) return scene
  const items = scene.items.filter((x) => x !== it)
  return settleScene({ ...scene, items })
}

/**
 * Puts pictures where a drag on the canvas left them: into frame `to` at
 * `to.index` among its other pictures, in the order given, or on their own
 * at `at`. On their own each keeps its place in the stacking order; into a
 * frame they keep theirs when the frame's order allows it, so the
 * planner's list of pictures stays as it was. Locked pictures stay where
 * they are, and a locked frame takes none in.
 */
export function dropImages(
  scene: Scene,
  ids: readonly string[],
  to: { frameId: string; index: number } | null,
  at: ReadonlyMap<string, { x: number; y: number }>
): Scene {
  const moving = [...new Set(ids)].flatMap((id) => {
    const it = image(scene, id)
    return it && !lockedIn(scene, id) ? it : []
  })
  if (!moving.length) return scene
  // A locked frame takes nothing in: they stay on their own.
  const target = to ? frame(scene, to.frameId) : undefined
  const f = target && !lockedIn(scene, target.id) ? target : undefined
  // An auto frame places them itself.
  const free = !f || f.layoutMode !== 'auto'
  const placed = moving.map((it): ImageItem => {
    const p = at.get(it.id)
    const moved = free && !!p && (p.x !== it.x || p.y !== it.y)
    const frameId = f?.id
    if (it.frameId === frameId && !moved) return it
    const { frameId: _was, ...rest } = it
    return {
      ...rest,
      ...(moved && p ? { x: p.x, y: p.y } : {}),
      ...(frameId ? { frameId } : {}),
    }
  })
  let items: Item[]
  if (f && to) {
    const out = new Set<Item>(moving)
    const rest = scene.items.filter((it) => !out.has(it))
    const siblings = rest.filter(
      (it) => it.kind === 'image' && it.frameId === f.id
    )
    const k = Math.min(Math.max(0, to.index), siblings.length)
    // Above the frame: what it holds paints over it.
    const lo = k > 0 ? rest.indexOf(siblings[k - 1]) + 1 : rest.indexOf(f) + 1
    const hi = k < siblings.length ? rest.indexOf(siblings[k]) : rest.length
    // The lowest of them: as many of the rest lie below it.
    const pos = scene.items.findIndex((it) => out.has(it))
    const p = Math.min(hi, Math.max(lo, pos))
    items = [...rest.slice(0, p), ...placed, ...rest.slice(p)]
  } else {
    const next = new Map<Item, Item>(moving.map((it, i) => [it, placed[i]]))
    items = scene.items.map((it) => next.get(it) ?? it)
  }
  if (items.every((it, i) => it === scene.items[i])) return scene
  return settleScene({ ...scene, items })
}

/**
 * The user gave a picture this width on the canvas: it keeps it from now
 * on (its height follows its shape). One outside a frame goes to `at`.
 * A locked one keeps its size.
 */
export function resizeImage(
  scene: Scene,
  id: string,
  width: number,
  at?: { x: number; y: number }
): Scene {
  if (lockedIn(scene, id)) return scene
  return updateImage(scene, id, (it) => {
    const w = Math.max(1, width)
    const moved = !!at && (at.x !== it.x || at.y !== it.y)
    if (it.sized && it.w === w && !moved) return it
    // settleScene gives an uncropped picture its height; a cropped one
    // keeps its box, so its height follows here.
    const h = it.crop ? (it.h * w) / it.w : it.h
    return { ...it, sized: true, w, h, ...(moved ? at : {}) }
  })
}

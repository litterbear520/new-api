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
import { createElement } from 'react'
import { toast } from 'sonner'

import { getImageBlob } from '@/features/draw/lib/storage'
import { findProject, newId, useBearDrawStore } from '@/stores/bear-draw-store'

import { failureLines } from '../components/parts/failure-text'
import { NoteLines } from '../components/parts/note-line'
import { nearestRatio, ratioSize } from '../constants'
import type { ImageItem, ImageRef, PictureJob, Ratio } from '../types'
import { composePrompt } from './agent/plan'
import {
  addImageAt,
  deleteImage,
  image,
  updateImage,
  updateImageCentred,
} from './canvas-model'
import type {
  NoteLine,
  QuickEditRequest,
  QuickEditResult,
  TextEditRequest,
} from './canvas/types'
import { pictureBlob } from './export'
import { projectImageModel } from './image-model'
import type { PictureError } from './picture-failure'
import {
  acquireSlot,
  drawingIn,
  emitFinished,
  errorOf,
  inputImages,
  releaseSlot,
  picturesEnv,
  sendPicture,
  type SentPicture,
  sentOf,
} from './pictures'
import { edit, editScene } from './project-edit'
import { MAX_ITEMS } from './scene/layout'
import { rotatedBox } from './scene/rotation'

/*
 * The canvas's 图像生成器 (G-01 to G-15): one picture from the user's words
 * as written, without the planner, drawn with the project's image model
 * and put in the middle of the view. No chat message holds it: the picture
 * itself (meta.generator) is its only record, and while it waits it lives
 * in this tab's memory only (storage.ts storedForm). One request at a time
 * in this tab; the chat's pictures draw alongside.
 */

export type GeneratorRef =
  /**
   * A finished picture on the canvas: it goes out as it looks there, as
   * `seen` (快捷编辑: as it looked when 开始画 was pressed, whatever is
   * done to it while the request waits its turn), or as `blob` (改文字:
   * as it looked when its words were read).
   */
  | {
      kind: 'canvas'
      nodeId: string
      label: string
      img: ImageRef
      seen?: ImageItem
      blob?: Blob
    }
  /** A picture uploaded in the panel: stored, not put on the canvas. */
  | { kind: 'upload'; img: ImageRef; label: string; file: string }

export type GenerateRequest = {
  projectId: string
  text: string
  ratio: Ratio
  model: string
  /** In the order picked: Image 1, 2 … of the request. */
  refs: readonly GeneratorRef[]
  /** Where the picture's middle goes (the middle of the view). */
  at: { x: number; y: number }
  /** Its width on the canvas (waitingWidth); WAITING_PX when not given. */
  width?: number
  /**
   * 快捷编辑 and 改文字 (M-12, M-23): the one reference is the picture to
   * edit, not one for a new picture; the new picture is that picture's
   * edit (meta.parentId), and the 图像生成器's panel keeps its own draft
   * and failures. `beside` (快捷编辑): the new picture keeps its top edge
   * when it arrives, else its middle.
   */
  edit?: { beside: boolean }
  /** Its name on the canvas; else the start of the words. */
  label?: string
}

/** How wide the waiting picture shows, in px on screen (G-10). */
export const WAITING_PX = 384

/**
 * The waiting picture's width on the canvas: WAITING_PX on screen, or 60%
 * of a view narrower than that (never under 96 px), at the zoom `scale`.
 * The picture that arrives keeps it; its pixels stay in `natural`.
 */
export function waitingWidth(viewPx: number, scale: number): number {
  const px = Math.max(96, Math.min(WAITING_PX, viewPx * 0.6))
  return Math.round(px / (scale > 0 ? scale : 1))
}

export type GenerateResult =
  | { status: 'done'; nodeId: string; notSaved: boolean }
  | { status: 'failed'; error: PictureError; model: string }
  /** Its waiting picture was deleted, or the project was. */
  | { status: 'cancelled' }
  /** The canvas holds MAX_ITEMS objects. */
  | { status: 'full' }
  /** Another request of the 图像生成器 is running. */
  | { status: 'busy' }

/** What the references are for (the replica's providerImagePrompt 'guide'). */
export const REFERENCE_USE =
  'They are references for a new picture: use their subject, style or composition as the description asks; if it asks to change one of them, edit that one.'

/** The prompt sent: which picture is which, the words as written, the ratio. */
export function generatorPrompt(
  text: string,
  ratio: Ratio,
  refs: readonly GeneratorRef[],
  edit = false
): string {
  if (edit) return composePrompt(text, ratio, false, ['the picture to edit'])
  let uploads = 0
  const roles = refs.map((r) =>
    r.kind === 'canvas'
      ? `reference「${r.label}」`
      : `reference (user picture ${++uploads})`
  )
  return composePrompt(
    text,
    ratio,
    false,
    roles,
    refs.length ? REFERENCE_USE : undefined
  )
}

/** What the panel held when it asked: back in it the next time it opens. */
export type GeneratorDraft = {
  text: string
  ratio: Ratio
  refs: readonly GeneratorRef[]
}

/** Each project's last request not drawn yet (memory only). */
const drafts = new Map<string, GeneratorDraft>()

/** The words, ratio and references to open the panel with, if any are left. */
export const generatorDraft = (projectId: string): GeneratorDraft | null =>
  drafts.get(projectId) ?? null

/** Forgets every project's draft (tests). */
export function clearGeneratorDrafts() {
  drafts.clear()
}

type Failed = Extract<GenerateResult, { status: 'failed' }>

/** The open panel of each project; true when it showed the failure itself. */
const panels = new Map<string, (r: Failed) => boolean>()

/**
 * The panel of `projectId` is open and says why a picture failed, unless
 * it holds another draft by now (false: a toast says it); returns the close.
 */
export function showFailuresIn(
  projectId: string,
  fn: (r: Failed) => boolean
): () => void {
  panels.set(projectId, fn)
  return () => {
    if (panels.get(projectId) === fn) panels.delete(projectId)
  }
}

/** The lines saying why the 图像生成器 drew nothing. */
export const failureNote = (r: Failed) =>
  failureLines(t, { status: 'failed', error: r.error, model: r.model })

/** A failure always reaches the user: in the open panel, else a toast. */
function tell(projectId: string, r: Failed) {
  if (panels.get(projectId)?.(r)) return
  toast.error(createElement(NoteLines, { lines: failureNote(r) }))
}

/** The picture's name on the canvas: the start of the words. */
function labelOf(text: string): string {
  const line = text.trim().split('\n')[0].trim()
  return line.slice(0, 14) || t('Picture')
}

let running = false
const watchers = new Set<() => void>()

function setRunning(on: boolean) {
  running = on
  for (const fn of watchers) fn()
}

/** Whether a request of the 图像生成器 is running in this tab. */
export const generatorRunning = () => running

/** Calls `fn` when a request starts or ends; returns the unwatch. */
export function watchGenerator(fn: () => void): () => void {
  watchers.add(fn)
  return () => {
    watchers.delete(fn)
  }
}

/** The bytes a reference goes out with; null when it cannot be read now. */
function refBlob(projectId: string, ref: GeneratorRef): Promise<Blob | null> {
  if (ref.kind === 'upload') return getImageBlob(ref.img.id, 'full')
  if (ref.blob) return Promise.resolve(ref.blob)
  const p = findProject(projectId)
  const it = p && image(p.scene, ref.nodeId)
  if (!it?.img || it.status !== 'ready') return Promise.resolve(null)
  return pictureBlob(ref.seen ?? it)
}

/**
 * Draws one picture on the canvas. A waiting picture shows at `at` until
 * it is there; a failure removes it (nothing charged). Deleting the waiting
 * picture cancels the request. The picture is the project's cost, not a
 * step of 撤销, and in no message. Never rejects.
 */
export async function generateOnCanvas(
  r: GenerateRequest
): Promise<GenerateResult> {
  if (running) return { status: 'busy' }
  const p = findProject(r.projectId)
  if (!p) return { status: 'cancelled' }
  if (p.scene.items.length >= MAX_ITEMS) return { status: 'full' }
  setRunning(true)
  if (!r.edit) {
    drafts.set(r.projectId, { text: r.text, ratio: r.ratio, refs: r.refs })
  }
  try {
    const res = await drawingIn(r.projectId, () => drawOne(r))
    if (r.edit) return res
    if (res.status === 'done') drafts.delete(r.projectId)
    if (res.status === 'failed') tell(r.projectId, res)
    return res
  } finally {
    setRunning(false)
  }
}

async function drawOne(r: GenerateRequest): Promise<GenerateResult> {
  const pid = r.projectId
  const nodeId = newId('n')
  const [w, h] = ratioSize(r.ratio)
  const prompt = generatorPrompt(r.text, r.ratio, r.refs, !!r.edit)
  const source = r.edit ? r.refs[0] : undefined
  const job: PictureJob = {
    model: r.model,
    prompt,
    transparent: false,
    inputs: r.refs.map((x) => x.img.id),
    ratio: r.ratio,
  }
  const label = r.label ?? labelOf(r.text)
  const start = Date.now()
  editScene(pid, (s) =>
    addImageAt(
      s,
      {
        id: nodeId,
        status: 'pending',
        natural: { w, h },
        label,
        meta: {
          generator: true,
          prompt: r.text.trim(),
          model: r.model,
          startedAt: start,
          ...(source?.kind === 'canvas' ? { parentId: source.nodeId } : {}),
        },
      },
      r.at,
      r.width ?? WAITING_PX
    )
  )
  const there = () => {
    const q = findProject(pid)
    return q != null && image(q.scene, nodeId) != null
  }
  if (!there()) return { status: 'full' }

  const abort = new AbortController()
  const unwatch = useBearDrawStore.subscribe(() => {
    if (!abort.signal.aborted && !there()) abort.abort()
  })
  try {
    // The tab's MAX_DRAWING requests are the chat's and these: it waits
    // its turn, shown waiting; deleted meanwhile, it sends nothing.
    if (!(await acquireSlot(abort.signal))) return { status: 'cancelled' }
    let drawn: SentPicture
    try {
      const images = await inputImages(r.refs.map((x) => () => refBlob(pid, x)))
      if (abort.signal.aborted) return { status: 'cancelled' }
      drawn = await sendPicture(job, {
        images,
        signal: abort.signal,
        start,
        onSent: () =>
          editScene(pid, (s) =>
            updateImage(s, nodeId, (n) => ({
              ...n,
              meta: { ...n.meta, sent: sentOf(job) },
            }))
          ),
        // Billed once the reply is in: the project pays even if the
        // picture is gone by now or cannot be stored.
        onBilled: (usd) => edit(pid, (q) => ({ ...q, cost: q.cost + usd })),
      })
    } finally {
      releaseSlot()
    }
    if (!there()) return { status: 'cancelled' }
    const { img } = drawn
    const arrive = r.edit?.beside ? updateImage : updateImageCentred
    editScene(pid, (s) =>
      arrive(s, nodeId, (n) => ({
        ...n,
        status: 'ready',
        img,
        natural: { w: img.w, h: img.h },
        meta: {
          ...n.meta,
          cost: drawn.cost,
          secs: drawn.secs,
          model: r.model,
          startedAt: undefined,
        },
      }))
    )
    // As a chat picture's: the page's alerts (storage full, done elsewhere).
    emitFinished({
      projectId: pid,
      nodeId,
      ok: true,
      label,
      notSaved: drawn.notSaved,
    })
    return { status: 'done', nodeId, notSaved: drawn.notSaved }
  } catch (error) {
    if (abort.signal.aborted) return { status: 'cancelled' }
    editScene(pid, (s) => deleteImage(s, nodeId))
    return { status: 'failed', error: errorOf(error), model: r.model }
  } finally {
    unwatch()
  }
}

/** One canvas picture changed by the image model (快捷编辑, 改文字). */
type PictureEdit = {
  it: ImageItem
  /** What the model is told, after which picture is which. */
  text: string
  ratio: Ratio
  /** Where the new picture waits: its middle and its width (world). */
  at: { x: number; y: number }
  width: number
  beside: boolean
  /** What goes out instead of the picture as it looks now. */
  blob?: Blob
  label?: string
  /** The panel is still there to say why it failed. */
  open: () => boolean
}

/**
 * The change drawn as one picture, the way 直接画一张 draws (one request,
 * the project's image model, nothing in the chat), the picture going out
 * as it looks. A failure the panel can no longer show comes as a toast.
 */
async function editOnCanvas(
  projectId: string,
  e: PictureEdit
): Promise<QuickEditResult> {
  const failed = (lines: readonly NoteLine[]): QuickEditResult => {
    if (!e.open()) toast.error(createElement(NoteLines, { lines }))
    return { status: 'failed', lines }
  }
  const img = e.it.img
  if (!img) return { status: 'cancelled' }
  const ids = picturesEnv()?.imageModels ?? []
  if (!ids.length) {
    return failed([
      t('This account has no image model, so nothing can be drawn here.'),
    ])
  }
  const model = projectImageModel(projectId, ids)
  const ref: GeneratorRef = {
    kind: 'canvas',
    nodeId: e.it.id,
    label: e.it.label,
    img,
    seen: e.it,
    ...(e.blob ? { blob: e.blob } : {}),
  }
  const res = await generateOnCanvas({
    projectId,
    text: e.text,
    ratio: e.ratio,
    model,
    refs: [ref],
    at: e.at,
    width: e.width,
    edit: { beside: e.beside },
    ...(e.label ? { label: e.label } : {}),
  })
  switch (res.status) {
    case 'done':
      return { status: 'done', id: res.nodeId }
    case 'failed':
      return failed(failureNote(res))
    case 'busy':
      return failed([
        t('Another picture is still drawing; try again once it is done.'),
      ])
    case 'full':
      return failed([t('At most 1,000 objects')])
    case 'cancelled':
      return res
  }
}

/**
 * 快捷编辑 (M-20 … M-25): the new picture waits in `box` (quickEditBox),
 * at its ratio.
 */
export function quickEdit(
  projectId: string,
  q: QuickEditRequest
): Promise<QuickEditResult> {
  return editOnCanvas(projectId, {
    it: q.it,
    text: q.text,
    ratio: q.ratio,
    // Its middle, so that its top edge is the picture's.
    at: { x: q.box.x + q.box.w / 2, y: q.box.y + q.box.h / 2 },
    width: q.box.w,
    beside: true,
    open: q.open,
  })
}

/**
 * 改文字 (M-12): the picture with the lines changed, drawn from the PNG
 * its words were read in, at the ratio nearest the picture's as it shows;
 * the new picture waits in the middle of the view (`at`, `width`: as
 * 直接画一张's), the picture itself stays.
 */
export function editPictureText(
  projectId: string,
  r: TextEditRequest,
  at: { x: number; y: number },
  width: number
): Promise<QuickEditResult> {
  const box = rotatedBox(r.it)
  return editOnCanvas(projectId, {
    it: r.it,
    text: r.brief,
    ratio: nearestRatio(box.w, box.h),
    at,
    width,
    beside: false,
    blob: r.png,
    label: t('Change text in picture'),
    open: r.open,
  })
}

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
import { DrawApiError, requestImage } from '@/features/draw/api'
import { costFromUsage, priceTokens } from '@/features/draw/lib/cost'
import { DrawKeyError, getDrawKey } from '@/features/draw/lib/draw-key'
import {
  uploadCopy,
  prepareImage,
  primeImageUrls,
} from '@/features/draw/lib/images'
import {
  getImageBlob,
  putImage,
  requestPersistence,
} from '@/features/draw/lib/storage'
import type { PricingModel } from '@/features/pricing/types'
import { getSelf } from '@/lib/api'
import { type AuthUser, useAuthStore } from '@/stores/auth-store'
import { findProject, newId, useBearDrawStore } from '@/stores/bear-draw-store'

import { MAX_DRAWING } from '../constants'
import type {
  ImageRef,
  PictureJob,
  ProgressItem,
  Project,
  Ratio,
  SentPrompt,
} from '../types'
import { image } from './canvas-model'
import type { PictureError } from './picture-failure'
import { addCost, editImage, editProgressItem, findPart } from './project-edit'

/*
 * Pictures are drawn outside React, at most MAX_DRAWING at once; the rest
 * wait here without sending anything, so a waiting picture is never
 * charged and can still be stopped. Each finished picture is stored in
 * IndexedDB and priced from the usage the API returned.
 */

export type PicturesEnv = {
  uid: number
  imageModels: string[]
  prices: Map<string, PricingModel>
  groupRatio: number
}

export type PictureTarget = {
  projectId: string
  messageId: string
  partId: string
  itemId: string
  nodeId: string
}

export type PictureOutcome = {
  ok: boolean
  cost: number
  error?: PictureError
}

export type PictureFinished = {
  projectId: string
  nodeId: string
  ok: boolean
  label: string
  /** Browser storage took no copy: the picture lasts while the page is open. */
  notSaved?: boolean
  /** Failed with no answer read: it may have been charged. */
  maybeCharged?: boolean
}

let env: PicturesEnv | null = null
const finishedListeners = new Set<(e: PictureFinished) => void>()

export function setPicturesEnv(next: PicturesEnv) {
  env = next
}

export function picturesEnv(): PicturesEnv | null {
  return env
}

export function onPictureFinished(fn: (e: PictureFinished) => void) {
  finishedListeners.add(fn)
  return () => {
    finishedListeners.delete(fn)
  }
}

/* ---------- queue ---------- */

let running = 0
const waiting: Array<() => void> = []

/**
 * One of the MAX_DRAWING requests this tab may have on their way, the
 * chat's and the 图像生成器's alike: true once it is taken, false when
 * `signal` aborted first (it then takes none and leaves the queue).
 */
export function acquireSlot(signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false)
  if (running < MAX_DRAWING) {
    running++
    return Promise.resolve(true)
  }
  return new Promise((resolve) => {
    const take = () => {
      signal?.removeEventListener('abort', drop)
      running++
      resolve(true)
    }
    const drop = () => {
      const i = waiting.indexOf(take)
      if (i >= 0) waiting.splice(i, 1)
      resolve(false)
    }
    waiting.push(take)
    signal?.addEventListener('abort', drop, { once: true })
  })
}

export function releaseSlot() {
  running--
  waiting.shift()?.()
}

/**
 * Runs one image request of a project, from its queue to its end: meanwhile
 * this tab is busy with the project (busyHere), the chat's pictures and the
 * 图像生成器's alike.
 */
export async function drawingIn<T>(
  projectId: string,
  work: () => Promise<T>
): Promise<T> {
  useBearDrawStore.getState().countDrawing(projectId, 1)
  try {
    return await work()
  } finally {
    useBearDrawStore.getState().countDrawing(projectId, -1)
  }
}

/** Pictures drawing or waiting right now, in every project. */
export function busyPictures(): number {
  return running + waiting.length
}

/* ---------- helpers ---------- */

/**
 * Tokens a picture usually takes on 小熊API (live logs 2026-10-25): the
 * output is 515 or 915 tokens whatever the ratio, an agent prompt is ~300
 * text tokens, each attached picture ~1521 image tokens, transparent ~2058.
 * A picture drawn from an input picture outputs more: median 1372 over 61
 * live pictures, 2026-10-31 to 11-06.
 */
const EST_TOKENS = {
  text: 300,
  out: 700,
  edit: 1372,
  clear: 2058,
  perImage: 1521,
}

/** Rough USD for one picture before it is drawn. */
export function estimatePicture(
  model: string,
  opts: { edit: boolean; refs: number; transparent: boolean; ratio?: Ratio }
): number | null {
  if (!env) return null
  const images = opts.edit ? Math.max(1, opts.refs) : opts.refs
  let out = EST_TOKENS.out
  if (opts.edit) out = EST_TOKENS.edit
  if (opts.transparent) out = EST_TOKENS.clear
  return priceTokens(
    env.prices.get(model),
    { p: EST_TOKENS.text, img: images * EST_TOKENS.perImage, c: out },
    env.groupRatio
  )
}

/**
 * 直接画一张's estimate, which 快捷编辑 and 改文字 show too: one picture
 * drawn as written from `refs` pictures.
 */
export const estimateDirect = (model: string, refs: number, ratio: Ratio) =>
  estimatePicture(model, { edit: refs > 0, refs, transparent: false, ratio })

/** What a picture's request sends, as 实际生图提示词 shows it. */
export const sentOf = (job: PictureJob): SentPrompt => ({
  model: job.model,
  prompt: job.prompt,
  ratio: job.ratio,
  pictures: job.inputs.length,
})

/** The chat's record of a canvas picture, if a message holds it. */
export function progressOf(p: Project, nodeId: string): ProgressItem | null {
  for (const m of p.messages) {
    if (m.role !== 'agent') continue
    for (const part of m.parts) {
      if (part.type !== 'progress') continue
      const it = part.items.find((x) => x.nodeId === nodeId)
      if (it) return it
    }
  }
  return null
}

/** 实际生图提示词 of one picture; `left`: the request left the browser. */
export type SentView = { sent: SentPrompt; left: boolean }

/**
 * Whether a chat picture's request went out: drawn, drawing, lost with the
 * page, or failed with an answer (or none read); not one that failed
 * before (no token, an unreadable attachment), was stopped while queued
 * or still waits.
 */
function leftBrowser(it: ProgressItem): boolean {
  switch (it.status) {
    case 'done':
    case 'drawing':
    case 'lost':
      return true
    case 'failed':
      return it.error?.reach !== 'unsent'
    default:
      return false
  }
}

/**
 * What a picture was sent, read from its chat job (pictures drawn before
 * the canvas kept it have only that), else from the picture (the
 * 图像生成器's). Null when there is nothing to show.
 */
export function sentPromptOf(p: Project, nodeId: string): SentView | null {
  const it = progressOf(p, nodeId)
  if (it?.job) {
    const left =
      leftBrowser(it) ||
      (it.status === 'stopped' && image(p.scene, nodeId)?.meta.sent != null)
    return { sent: sentOf(it.job), left }
  }
  const sent = image(p.scene, nodeId)?.meta.sent
  return sent ? { sent, left: true } : null
}

/**
 * A request that failed after it left the browser: errorOf tells an
 * answer with an error (nothing charged) from none (maybe charged).
 */
class FailedAfterSending extends Error {
  constructor(readonly reason: unknown) {
    super(reason instanceof Error ? reason.message : 'Failed')
  }
}

/**
 * Sent, but no answer was read: the connection failed (0), a stream was
 * cut short (2xx) or a gateway stopped waiting (504, 524) while the model
 * may still have drawn and billed it. A failure after the picture came
 * back (it was billed) counts the same.
 */
function unanswered(error: unknown): boolean {
  if (!(error instanceof DrawApiError)) return true
  if (error.kind !== 'busy') return false
  const s = error.status
  return s === 0 || (s >= 200 && s < 300) || s === 504 || s === 524
}

/** What the user is told about a failed request (picture-failure.ts). */
export function errorOf(error: unknown): PictureError {
  if (error instanceof FailedAfterSending) {
    const said: PictureError = { ...errorOf(error.reason) }
    delete said.reach
    return unanswered(error.reason) ? { ...said, reach: 'unanswered' } : said
  }
  // Anything else failed before the request left: nothing was charged.
  const reach = 'unsent' as const
  if (error instanceof DrawApiError) {
    return {
      kind: error.kind,
      message: error.message,
      status: error.status,
      ...(error.code ? { code: error.code } : {}),
      reach,
    }
  }
  if (error instanceof DrawKeyError) {
    return { kind: 'auth', message: error.message, reach }
  }
  if (error instanceof Error) {
    return { kind: 'other', message: error.message, reach }
  }
  return { kind: 'other', reach }
}

/** Re-reads the user so the balance shows what drawing has spent. */
export async function refreshBalance() {
  try {
    const res = (await getSelf()) as { success?: boolean; data?: AuthUser }
    if (res?.success && res.data) useAuthStore.getState().auth.setUser(res.data)
  } catch {
    // The balance refreshes on the next page load.
  }
}

/** A picture sent along with a request, numbered as the prompt names it. */
export type InputImage = { blob: Blob; name: string }

/**
 * The copies of these pictures that go out, in this order (Image 1, 2 …);
 * throws 'unreadable' for one that cannot be read.
 */
export async function inputImages(
  blobs: ReadonlyArray<() => Promise<Blob | null>>
): Promise<InputImage[]> {
  const out: InputImage[] = []
  for (const [i, read] of blobs.entries()) {
    let blob: Blob | null = null
    try {
      const stored = await read()
      blob = stored && (await uploadCopy(stored))
    } catch {
      blob = null
    }
    if (!blob) {
      throw new DrawApiError('unreadable', 'An attached picture cannot be read')
    }
    out.push({
      blob,
      name: `image-${i + 1}.${blob.type.includes('jpeg') ? 'jpg' : 'png'}`,
    })
  }
  return out
}

const storedPictures = (ids: string[]) =>
  inputImages(ids.map((id) => () => getImageBlob(id, 'full')))

function currentItem(t: PictureTarget): ProgressItem | null {
  const found = findPart(findProject(t.projectId), t.partId)
  if (!found || found.part.type !== 'progress') return null
  return found.part.items.find((it) => it.id === t.itemId) ?? null
}

/**
 * The one request of a picture. A token not seen to allow the model gets
 * it before (getDrawKey); one the API turned down is fetched again for the
 * next try. This picture is not sent again (one request per picture,
 * canvas-plan.md).
 */
async function callImage(
  job: PictureJob,
  images: InputImage[],
  signal: AbortSignal | undefined,
  onSent: () => void
) {
  const e = env
  if (!e) throw new Error('Drawing is not ready')
  const key = await getDrawKey(e.uid, e.imageModels, job.model)
  onSent()
  try {
    return await requestImage({
      key,
      model: job.model,
      prompt: job.prompt,
      clear: job.transparent,
      images,
      signal,
    })
  } catch (error) {
    if (error instanceof DrawApiError && error.kind === 'auth') {
      await getDrawKey(e.uid, e.imageModels, job.model, true).catch(
        () => undefined
      )
    }
    throw error
  }
}

/** Tells onPictureFinished's listeners (the page's alerts) about a picture. */
export function emitFinished(e: PictureFinished) {
  finishedListeners.forEach((fn) => {
    try {
      fn(e)
    } catch {
      // A listener's failure must not break drawing.
    }
  })
}

/* ---------- drawing ---------- */

async function draw(
  t: PictureTarget,
  job: PictureJob,
  paid: { usd: number }
): Promise<PictureOutcome> {
  const e = env
  if (!e) throw new Error('Drawing is not ready')
  const start = Date.now()
  editProgressItem(t.projectId, t.partId, t.itemId, {
    status: 'drawing',
    startedAt: start,
  })
  editImage(t.projectId, t.nodeId, (n) => ({
    ...n,
    status: 'pending',
    meta: { ...n.meta, startedAt: start },
  }))
  const { img, cost, secs, notSaved } = await sendPicture(job, {
    images: await storedPictures(job.inputs),
    start,
    onSent: () =>
      editImage(t.projectId, t.nodeId, (n) => ({
        ...n,
        meta: { ...n.meta, sent: sentOf(job) },
      })),
    onBilled: (usd) => {
      paid.usd = usd
      addCost(t.projectId, t.messageId, usd)
    },
  })
  editProgressItem(t.projectId, t.partId, t.itemId, {
    status: 'done',
    img,
    secs,
    cost,
    error: undefined,
  })
  editImage(t.projectId, t.nodeId, (n) => ({
    ...n,
    status: 'ready',
    img,
    natural: { w: img.w, h: img.h },
    meta: { ...n.meta, cost, secs, model: job.model, startedAt: undefined },
  }))
  const label = currentItem(t)?.label ?? ''
  emitFinished({
    projectId: t.projectId,
    nodeId: t.nodeId,
    ok: true,
    label,
    notSaved,
  })
  return { ok: true, cost }
}

/** One picture that came back, stored and priced. */
export type SentPicture = {
  img: ImageRef
  cost: number
  secs: number
  /** Browser storage took no copy: the picture lives in this tab's memory only. */
  notSaved: boolean
}

/**
 * Sends one request to the image model and stores the picture it returns.
 * `onSent` runs as the request leaves, `onBilled` with the price as soon
 * as the reply with its usage is in: that money is spent whatever happens
 * to the picture after. A picture browser storage will not take lives in
 * this tab's memory (notSaved). Throws when there is no picture (errorOf
 * says why and whether it may have been charged); `signal` cancels a
 * request still on its way.
 */
export async function sendPicture(
  job: PictureJob,
  opts: {
    images: InputImage[]
    signal?: AbortSignal
    start?: number
    onSent?: () => void
    onBilled?: (usd: number) => void
  }
): Promise<SentPicture> {
  const e = env
  if (!e) throw new Error('Drawing is not ready')
  const start = opts.start ?? Date.now()
  let sent = false
  try {
    const result = await callImage(job, opts.images, opts.signal, () => {
      sent = true
      opts.onSent?.()
    })
    // Every picture in a reply is billed, but we ask for one; extra ones are dropped.
    const cost =
      costFromUsage(e.prices.get(job.model), result.usage, e.groupRatio) ??
      estimatePicture(job.model, {
        edit: job.inputs.length > 0,
        refs: job.inputs.length,
        transparent: job.transparent,
        ratio: job.ratio,
      }) ??
      0
    opts.onBilled?.(cost)
    void refreshBalance()
    const pic = result.images[0]
    const imgId = newId('i')
    const prepared = await prepareImage(pic.blob, job.transparent)
    primeImageUrls(imgId, pic.blob, prepared.thumb)
    let notSaved = false
    try {
      await putImage(e.uid, imgId, pic.blob, prepared.thumb)
      requestPersistence()
    } catch {
      // Full, or IndexedDB failing otherwise: the bytes stay in this page.
      notSaved = true
    }
    const secs = Math.max(1, Math.round((Date.now() - start) / 1000))
    const img: ImageRef = {
      id: imgId,
      w: prepared.w,
      h: prepared.h,
      clear: job.transparent,
    }
    return { img, cost, secs, notSaved }
  } catch (error) {
    throw sent ? new FailedAfterSending(error) : error
  }
}

/**
 * Queues one picture. Resolves when it is done, failed or stopped; never
 * rejects. The progress item must already exist (status 'queued').
 */
export function drawPicture(
  t: PictureTarget,
  job: PictureJob
): Promise<PictureOutcome> {
  return drawingIn(t.projectId, () => queuePicture(t, job))
}

async function queuePicture(
  t: PictureTarget,
  job: PictureJob
): Promise<PictureOutcome> {
  await acquireSlot()
  const paid = { usd: 0 }
  try {
    const item = currentItem(t)
    // Stopped or deleted while waiting: send nothing.
    if (!item || item.status !== 'queued') {
      return { ok: false, cost: 0 }
    }
    return await draw(t, job, paid)
  } catch (error) {
    const err = errorOf(error)
    editProgressItem(t.projectId, t.partId, t.itemId, {
      status: 'failed',
      error: err,
    })
    editImage(t.projectId, t.nodeId, (n) => ({
      ...n,
      status: 'failed',
      meta: { ...n.meta, startedAt: undefined },
    }))
    const label = currentItem(t)?.label ?? ''
    emitFinished({
      projectId: t.projectId,
      nodeId: t.nodeId,
      ok: false,
      label,
      maybeCharged: err.reach === 'unanswered',
    })
    return { ok: false, cost: paid.usd, error: err }
  } finally {
    releaseSlot()
  }
}

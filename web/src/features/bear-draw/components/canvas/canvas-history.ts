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
import { findProject } from '@/stores/bear-draw-store'

import { progressOf, sentPromptOf } from '../../lib/pictures'
import { arrangeScene, edit } from '../../lib/project-edit'
import {
  type Applied,
  type Burst,
  type CaughtUp,
  emptyHistory,
  type History,
  push,
  redo,
  type Step,
  undo,
} from '../../lib/scene/history'
import type { ImageItem, Project } from '../../types'

/*
 * 撤销 and 重做 of what the user did on the canvas: one record per project,
 * in memory only (lib/scene/history.ts). Every edit the canvas commits and
 * every delete is a step; the drawing's own writes are none, and they stay
 * when a step around them is undone.
 */

const records = new Map<string, History>()
const watchers = new Set<() => void>()

function keep(projectId: string, h: History) {
  records.set(projectId, h)
  for (const w of watchers) w()
}

/** Whether the project has a step to undo and one to redo. */
export function historySteps(projectId: string): {
  undo: boolean
  redo: boolean
} {
  const h = records.get(projectId)
  return { undo: !!h?.past.length, redo: !!h?.future.length }
}

/** Calls `fn` whenever any project's steps change; returns the unwatch. */
export function watchHistory(fn: () => void): () => void {
  watchers.add(fn)
  return () => watchers.delete(fn)
}

/** Forgets every project's steps (tests). */
export function clearCanvasHistory() {
  records.clear()
  for (const w of watchers) w()
}

/**
 * Keeps `step` as the project's newest, or joins it to the newest when
 * both are of one burst (arrow-key nudges); null when it changed nothing.
 */
export function recordStep(
  projectId: string,
  step: Step,
  burst?: Burst
): Step | null {
  const h = records.get(projectId) ?? emptyHistory
  const next = push(h, step, burst)
  if (next === h) return null
  keep(projectId, next)
  return step
}

/**
 * A picture still drawing when it was deleted may have finished, failed or
 * stopped since; the drawing could not update a picture that was gone, so
 * it comes back as its progress item in the chat ended, with what its job
 * sent (one deleted while queued was sent after). One still drawing stays
 * pending and is updated when it finishes. One of the 图像生成器 was
 * cancelled when it was deleted: it does not come back.
 */
function caughtUpImage(p: Project, node: ImageItem): ImageItem | null {
  if (node.status !== 'pending') return node
  if (node.meta.generator) return null
  const item = progressOf(p, node.id)
  const view = sentPromptOf(p, node.id)
  const sent = view?.left ? view.sent : null
  const meta = {
    ...node.meta,
    startedAt: undefined,
    ...(sent ? { sent } : {}),
  }
  switch (item?.status) {
    case 'done':
      if (!item.img) return node
      return {
        ...node,
        status: 'ready',
        img: item.img,
        natural: { w: item.img.w, h: item.img.h },
        meta: { ...meta, cost: item.cost, secs: item.secs, model: item.model },
      }
    case 'failed':
      return { ...node, status: 'failed', meta }
    case 'stopped':
    case 'lost':
      return { ...node, status: 'stopped', meta }
    case 'drawing':
      return sent ? { ...node, meta: { ...node.meta, sent } } : node
    default:
      return node
  }
}

const caughtUp =
  (p: Project): CaughtUp =>
  (it) =>
    it.kind === 'image' ? caughtUpImage(p, it) : it

/**
 * Undoes or redoes the project's newest step on its scene as it is now.
 * Returns what it did (the selection to show, the fields kept as they
 * are), or null when there was nothing to do.
 */
export function stepCanvas(
  projectId: string,
  which: 'undo' | 'redo'
): Applied | null {
  const h = records.get(projectId)
  const p = findProject(projectId)
  if (!h || !p) return null
  const done = (which === 'undo' ? undo : redo)(h, p.scene, caughtUp(p))
  if (!done) return null
  keep(projectId, done.history)
  arrangeScene(projectId, () => done.scene)
  return done
}

/**
 * Takes back one step, the newest or not (the 撤销 of a delete toast):
 * only what it did, on the scene as it is now. It is then the next step to
 * redo, as after 撤销. False when it is no longer there to take back
 * (undone already).
 */
export function takeBack(projectId: string, step: Step): boolean {
  const h = records.get(projectId)
  const p = findProject(projectId)
  if (!h || !p || !h.past.includes(step)) return false
  const only: History = { past: [step], future: [], burst: null }
  const done = undo(only, p.scene, caughtUp(p))
  keep(projectId, {
    past: h.past.filter((s) => s !== step),
    future: [...h.future, step],
    burst: null,
  })
  if (done) {
    edit(projectId, (q) =>
      q.scene === done.scene ? q : { ...q, scene: done.scene }
    )
  }
  return true
}

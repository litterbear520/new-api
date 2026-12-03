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
  DEFAULT_IMAGE_MODEL,
  IMAGE_MODEL_META,
  STORAGE_KEYS,
} from '../constants'

/*
 * The composer's 出图模型: 自动 (null) or one model the user picked. A
 * picked model is the only one a message draws with; 自动 is the
 * recommended model, or the first the account has.
 */

/** null: 自动. */
export type ImageModelPick = string | null

/** What 自动 draws with on an account with these models (best first). */
export function autoImageModel(available: readonly string[]): string {
  if (available.includes(DEFAULT_IMAGE_MODEL)) return DEFAULT_IMAGE_MODEL
  return available[0] ?? DEFAULT_IMAGE_MODEL
}

/** The pick while the account still has it; one it lost is 自动 again. */
export function pickedImageModel(
  pick: ImageModelPick,
  available: readonly string[]
): ImageModelPick {
  return pick && available.includes(pick) ? pick : null
}

/**
 * What a picture drawn without the planner (直接画一张, 快捷编辑, 改文字)
 * draws with in this project: its pick, else 自动.
 */
export function projectImageModel(
  projectId: string,
  available: readonly string[]
): string {
  return (
    pickedImageModel(readImageModelPick(projectId), available) ??
    autoImageModel(available)
  )
}

/** The model's own name, e.g. GPT Image 2.6 Sunburst. */
export function imageModelName(id: string): string {
  return IMAGE_MODEL_META[id]?.name ?? id
}

const keyOf = (projectId: string) => `${STORAGE_KEYS.imageModel}:${projectId}`

/**
 * Picks this tab could not store (storage blocked or full): they win over
 * what storage holds, which is older, while this tab is open.
 */
const unstored = new Map<string, ImageModelPick>()
const watchers = new Set<() => void>()

/**
 * The pick of a project in this browser tab: a reload keeps it, another
 * tab or a closed one starts at 自动. The composer and the canvas's 图像生成器
 * read and change this one pick.
 */
export function readImageModelPick(projectId: string): ImageModelPick {
  if (unstored.has(projectId)) return unstored.get(projectId) ?? null
  try {
    return sessionStorage.getItem(keyOf(projectId)) || null
  } catch {
    return null
  }
}

export function writeImageModelPick(projectId: string, pick: ImageModelPick) {
  try {
    if (pick) sessionStorage.setItem(keyOf(projectId), pick)
    else sessionStorage.removeItem(keyOf(projectId))
    unstored.delete(projectId)
  } catch {
    unstored.set(projectId, pick)
  }
  for (const fn of watchers) fn()
}

/** Calls `fn` whenever a pick changes; returns the unwatch. */
export function watchImageModelPicks(fn: () => void): () => void {
  watchers.add(fn)
  return () => {
    watchers.delete(fn)
  }
}

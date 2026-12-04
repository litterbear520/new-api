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
import { getImageBlob } from '@/features/draw/lib/storage'

import type { Preset } from '../components/composer/composer-chips'
import { RATIOS, STORAGE_KEYS } from '../constants'
import type { Attachment, Ratio, Scene } from '../types'

/*
 * What is being written in a project's box (S-26): kept per project in
 * this tab's sessionStorage, so a reload keeps it and closing the tab
 * drops it. startProject (lib/start-project.ts) writes the first one
 * before the project opens; the box reads it when it mounts and writes
 * every change. The home page's box is kept the same way, under HOME_DRAFT,
 * until its message is sent. Older builds do not know the key; their
 * picture sweep reads sessionStorage whole, so the pictures named here stay.
 */

/** Where the home page's box is kept, in place of a project id. */
export const HOME_DRAFT = 'home'

export type ComposerDraft = {
  v: 1
  text: string
  refs: Attachment[]
  skillId?: string
  /** The 玩法 whole, so showing it again needs no gallery. */
  preset?: Preset
  /** Left out for 自动. */
  ratio?: Ratio
}

const keyOf = (projectId: string) => `${STORAGE_KEYS.composer}:${projectId}`

/**
 * Drafts this tab could not store (storage blocked or full): they win over
 * what storage holds, which is older, while this tab is open.
 */
const unstored = new Map<string, ComposerDraft | null>()

const isText = (x: unknown): x is string => typeof x === 'string'

const isRatio = (x: unknown): x is Ratio => RATIOS.includes(x as Ratio)

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

function isRef(x: unknown): x is Attachment {
  return (
    isRecord(x) &&
    isText(x.id) &&
    typeof x.w === 'number' &&
    typeof x.h === 'number'
  )
}

function isPreset(x: unknown): x is Preset {
  return (
    isRecord(x) &&
    isText(x.id) &&
    isText(x.title) &&
    typeof x.needsPhoto === 'boolean' &&
    isText(x.hint) &&
    isText(x.prompt)
  )
}

/** `raw` as a draft; null when it is not one (damaged, or another shape). */
export function composerDraftOf(raw: unknown): ComposerDraft | null {
  if (!isRecord(raw)) return null
  const { v, text, refs, skillId, preset, ratio } = raw
  if (v !== 1 || !isText(text)) return null
  if (!Array.isArray(refs) || !refs.every(isRef)) return null
  if (skillId !== undefined && !isText(skillId)) return null
  if (preset !== undefined && !isPreset(preset)) return null
  if (ratio !== undefined && !isRatio(ratio)) return null
  return {
    v: 1,
    text,
    refs,
    ...(isText(skillId) && skillId ? { skillId } : {}),
    ...(isPreset(preset) ? { preset } : {}),
    ...(isRatio(ratio) && ratio !== 'auto' ? { ratio } : {}),
  }
}

const isEmpty = (d: ComposerDraft) =>
  d.text === '' &&
  d.refs.length === 0 &&
  !d.skillId &&
  !d.preset &&
  (d.ratio ?? 'auto') === 'auto'

export function readComposerDraft(projectId: string): ComposerDraft | null {
  if (unstored.has(projectId)) return unstored.get(projectId) ?? null
  try {
    const raw = sessionStorage.getItem(keyOf(projectId))
    return raw ? composerDraftOf(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

/** Keeps `draft` for project `projectId`; null or an empty box removes it. */
export function writeComposerDraft(
  projectId: string,
  draft: ComposerDraft | null
): void {
  const keep = draft && !isEmpty(draft) ? draft : null
  try {
    if (keep) sessionStorage.setItem(keyOf(projectId), JSON.stringify(keep))
    else sessionStorage.removeItem(keyOf(projectId))
    unstored.delete(projectId)
  } catch {
    unstored.set(projectId, keep)
  }
}

/** The drafts only this tab's memory holds: the picture sweep keeps theirs. */
export const unstoredDrafts = (): ComposerDraft[] =>
  [...unstored.values()].filter((d): d is ComposerDraft => d != null)

/**
 * The ids of `refs` whose picture is gone since the draft was written:
 * deleted from this browser, or taken from the canvas (`nodeId`) and that
 * object is no longer on `scene`. A picture that cannot be looked up stays.
 */
export async function goneRefs(
  refs: readonly Attachment[],
  scene: Scene | null
): Promise<string[]> {
  const gone: string[] = []
  for (const r of refs) {
    if (r.nodeId && scene && !scene.items.some((it) => it.id === r.nodeId)) {
      gone.push(r.id)
      continue
    }
    const blob = await getImageBlob(r.id, 'thumb').catch(() => undefined)
    if (blob === null) gone.push(r.id)
  }
  return gone
}

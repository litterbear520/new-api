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
import { STORAGE_KEYS } from '../constants'
import type { Attachment } from '../types'

/*
 * What is filled in a 开始制作 form (an idea's window, a skill's page),
 * kept per account and per idea or skill in this tab's sessionStorage
 * (H-21): closing the window, going to the next idea or reloading keeps
 * it; closing the tab drops it. Its pictures are stored ones, or files of
 * 我的素材 (`library: true`) copied in only when the form is sent. Older
 * builds do not know the key; their picture sweep reads sessionStorage
 * whole, so the pictures named here stay.
 */

export type StartSource = { kind: 'idea' | 'skill'; id: string }

export type StartDraft = {
  v: 1
  /** Text answers by field key (the 补充描述, a template's blanks, 其他). */
  values: Record<string, string>
  /** The options picked by field key. */
  picks: Record<string, string[]>
  files: Attachment[]
  /** The deliverables to make, by key; left out for all of them. */
  deliverables?: string[]
}

export const emptyStartDraft = (): StartDraft => ({
  v: 1,
  values: {},
  picks: {},
  files: [],
})

const keyOf = (uid: number | null, s: StartSource) =>
  `${STORAGE_KEYS.start}${uid == null ? '' : `.${uid}`}:${s.kind}:${s.id}`

/** Forms storage refused (blocked or full): kept while this tab is open. */
const unstored = new Map<string, StartDraft | null>()

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

const isTextList = (x: unknown): x is string[] =>
  Array.isArray(x) && x.every((v) => typeof v === 'string')

function isFile(x: unknown): x is Attachment {
  return (
    isRecord(x) &&
    typeof x.id === 'string' &&
    typeof x.w === 'number' &&
    typeof x.h === 'number'
  )
}

/** `raw` as a form; null when it is not one (damaged, or another shape). */
export function startDraftOf(raw: unknown): StartDraft | null {
  if (!isRecord(raw) || raw.v !== 1) return null
  const { values, picks, files, deliverables } = raw
  if (
    !isRecord(values) ||
    !Object.values(values).every((v) => typeof v === 'string')
  ) {
    return null
  }
  if (!isRecord(picks) || !Object.values(picks).every(isTextList)) return null
  if (!Array.isArray(files) || !files.every(isFile)) return null
  if (deliverables !== undefined && !isTextList(deliverables)) return null
  return {
    v: 1,
    values: values as Record<string, string>,
    picks: picks as Record<string, string[]>,
    files,
    ...(deliverables ? { deliverables } : {}),
  }
}

/** The form kept for `source`, or an empty one. */
export function readStartDraft(
  uid: number | null,
  source: StartSource
): StartDraft {
  const key = keyOf(uid, source)
  if (unstored.has(key)) return unstored.get(key) ?? emptyStartDraft()
  try {
    const raw = sessionStorage.getItem(key)
    return (raw && startDraftOf(JSON.parse(raw))) || emptyStartDraft()
  } catch {
    return emptyStartDraft()
  }
}

/** Keeps the form of `source`; null removes it (it was sent). */
export function writeStartDraft(
  uid: number | null,
  source: StartSource,
  draft: StartDraft | null
): void {
  const key = keyOf(uid, source)
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft))
    else sessionStorage.removeItem(key)
    unstored.delete(key)
  } catch {
    unstored.set(key, draft)
  }
}

/** The forms only this tab's memory holds: the picture sweep keeps theirs. */
export const unstoredStartDrafts = (): StartDraft[] =>
  [...unstored.values()].filter((d): d is StartDraft => d != null)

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
// @ts-nocheck: excerpts of the live build, typed as they were there.
/*
 * The live build's (my-ui 51018659e) code that deletes pictures or reads
 * and writes the brand kit, word for word, copied out of the files named
 * above each part; only imports are repointed. A store method becomes a
 * function of the same lines (marked). Tests run it as an older tab, or
 * the page rolled back, would.
 */
import { t } from 'i18next'
import { toast } from 'sonner'

import { revokeImageUrls } from '@/features/draw/lib/images'
import {
  deleteImages,
  deleteRoom as deleteStoredRoom,
  imagesOf,
} from '@/features/draw/lib/storage'
import type { DrawRoom } from '@/features/draw/types'
import { findProject, newId, useBearDrawStore } from '@/stores/bear-draw-store'
import { useDrawStore } from '@/stores/draw-store'

import { STORAGE_KEYS } from '../constants'
import { images } from '../lib/canvas-model'
import { stop } from '../lib/engine'
import { loadProjects, removeProjectRecord } from '../lib/storage'
import type { BrandKit, ImageRef, Project } from '../types'

/* ---- lib/storage.ts ---- */

/** Every stored picture a project refers to. */
function imageIdsOf(p: Project): Set<string> {
  const ids = new Set<string>()
  for (const it of images(p.scene)) if (it.img) ids.add(it.img.id)
  for (const m of p.messages) {
    if (m.role === 'user') {
      for (const r of m.refs) ids.add(r.id)
      continue
    }
    for (const part of m.parts) {
      if (part.type !== 'progress') continue
      for (const it of part.items) {
        if (it.img) ids.add(it.img.id)
        // Drawing a failed picture again sends these.
        for (const id of it.job?.inputs ?? []) ids.add(id)
      }
    }
  }
  // The planner's own conversation is sent again on the next turn.
  for (const m of p.transcript ?? []) {
    if (m.role === 'user') for (const id of m.images ?? []) ids.add(id)
  }
  return ids
}

/**
 * Every picture this user's stored projects refer to. The classic drawing
 * page keeps these when it deletes a conversation: copied projects point at
 * its pictures.
 */
async function storedImageIds(uid: number): Promise<Set<string>> {
  const ids = new Set<string>()
  for (const p of await loadProjects(uid)) {
    for (const id of imageIdsOf(p)) ids.add(id)
  }
  return ids
}

/* ---- lib/engine.ts ---- */

/** Deletes a project and the pictures only it uses. */
export async function deleteProject(projectId: string): Promise<void> {
  const store = useBearDrawStore.getState()
  const p = findProject(projectId)
  if (!p) return
  stop(projectId, { quiet: true })
  store.removeProject(projectId)
  try {
    await removeProjectRecord(projectId)
  } catch {
    // The record is still stored and would come back on reload, so the
    // project and its pictures stay.
    if (!findProject(projectId)) useBearDrawStore.getState().putProject(p)
    toast.error(t('Delete failed'))
    return
  }
  // Pictures copied from the classic page still belong to its conversations.
  if (p.migrated) return
  const keep = new Set<string>()
  for (const other of useBearDrawStore.getState().projects) {
    for (const id of imageIdsOf(other)) keep.add(id)
  }
  const logo = store.brandKit?.logo?.id
  if (logo) keep.add(logo)
  const drop = [...imageIdsOf(p)].filter((id) => !keep.has(id))
  revokeImageUrls(drop)
  await deleteImages(drop).catch(() => undefined)
}

/* ---- features/draw/lib/actions.ts ---- */

/** Pictures that other conversations or the new drawing page still use. */
async function picturesInUse(room: DrawRoom): Promise<Set<string>> {
  const { rooms, uid } = useDrawStore.getState()
  const keep = new Set(rooms.flatMap((r) => imagesOf(r).map((img) => img.id)))
  const design = useBearDrawStore.getState()
  if (design.uid === uid) {
    for (const p of design.projects) {
      for (const id of imageIdsOf(p)) keep.add(id)
    }
    const logo = design.brandKit?.logo?.id
    if (logo) keep.add(logo)
  }
  const stored =
    uid == null ? null : await storedImageIds(uid).catch(() => null)
  // Unknown whether a project uses them: keep them all.
  for (const id of stored ?? imagesOf(room).map((img) => img.id)) keep.add(id)
  return keep
}

export async function removeStoredRoom(room: DrawRoom) {
  const keep = await picturesInUse(room)
  await deleteStoredRoom(room, keep)
  revokeImageUrls(
    imagesOf(room)
      .map((img) => img.id)
      .filter((id) => !keep.has(id))
  )
}

/* ---- stores/bear-draw-store.ts ---- */

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}

/** False when the browser refused (private mode, full storage). */
function writeJson(key: string, value: unknown): boolean {
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/** Per-account keys, so two accounts on one browser keep their own kits. */
const userKey = (key: string, uid: number | null) =>
  uid == null ? key : `${key}.${uid}`

/** The store's `init`, its brand kit line. */
export function initBrandKit(uid: number): BrandKit | null {
  return (readJson(userKey(STORAGE_KEYS.brand, uid)) as BrandKit) ?? null
}

/** The store's `setBrandKit` (its `get().uid` is `uid` here). */
export function setBrandKit(uid: number, kit: BrandKit | null): void {
  writeJson(userKey(STORAGE_KEYS.brand, uid), kit)
}

/* ---- components/dialogs/brand-kit-form.ts ---- */

export type BrandColor = { id: string; value: string }

/** The editor's state: colours keep ids, selling points stay raw text. */
export type BrandKitDraft = {
  name: string
  colors: BrandColor[]
  fonts: string
  tone: string
  points: string
  logo: ImageRef | null
  notes: string
}

const DEFAULT_COLORS = ['#1F3A5F', '#E9E2D6']

export function draftFromKit(kit: BrandKit | null): BrandKitDraft {
  return {
    name: kit?.name ?? '',
    colors: (kit?.colors.length ? kit.colors : DEFAULT_COLORS).map((value) => ({
      id: newId('c'),
      value,
    })),
    fonts: kit?.fonts ?? '现代无衬线',
    tone: kit?.tone ?? '',
    points: (kit?.points ?? []).join('\n'),
    logo: kit?.logo ?? null,
    notes: kit?.notes ?? '',
  }
}

/** Selling points: one per line, blank lines dropped. */
export function splitPoints(text: string): string[] {
  return text
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
}

export function kitFromDraft(draft: BrandKitDraft): BrandKit {
  return {
    name: draft.name.trim(),
    colors: draft.colors.map((c) => c.value.toUpperCase()),
    fonts: draft.fonts.trim(),
    tone: draft.tone.trim(),
    points: splitPoints(draft.points),
    logo: draft.logo,
    notes: draft.notes.trim(),
  }
}

/* ---- lib/agent/prompt.ts ---- */

export function brandLines(kit: BrandKit): string {
  const lines = [`## 品牌套件（这次要套用）`, `- 品牌名：${kit.name}`]
  if (kit.colors.length) {
    lines.push(`- 品牌色：${kit.colors.join('、')}（第一个是主色）`)
  }
  if (kit.fonts) lines.push(`- 字体：${kit.fonts}`)
  if (kit.tone) lines.push(`- 调性：${kit.tone}`)
  if (kit.points.length) lines.push(`- 可以用的卖点：${kit.points.join('；')}`)
  if (kit.notes) lines.push(`- 备注：${kit.notes}`)
  if (kit.logo) {
    lines.push(
      '- 用户有 logo 图；需要 logo 的条目，系统会把它作为参考图一起发给出图模型（在 prompt 里写明 logo 放在哪）。'
    )
  }
  return lines.join('\n')
}

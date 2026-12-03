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

import { copyImage, getImageBlob } from '@/features/draw/lib/storage'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import type { BrandKit, ImageRef } from '../../types'
import { brandOf } from '../brand-kit'
import { brandKey, notesKey } from './brand-watch'
import { adoptedId, hashText, projectionOf } from './derive'
import {
  brandProject,
  deleteFile,
  loadFiles,
  PictureGone,
  restoreKeys,
  takeIn,
  takeOut,
} from './files'
import { createKit, loadKit, newKit, saveKit } from './kits'
import {
  type AssetNotes,
  DESCRIPTION_MAX,
  type Kit,
  type KitRecord,
  NAME_MAX,
} from './types'

/*
 * `bear-draw.brand.<uid>` is the active brand kit as the planner and older
 * builds read it (a projection). reconcile takes in what was written there
 * by anything but 我的素材 (an older build, the old brand dialog, a user
 * from before 我的素材), using the copy of what 我的素材 wrote last
 * (AssetNotes.sent) as the base:
 *
 * - no notes yet: the kit there becomes a brand kit (fixed id, so two tabs
 *   make one), the key stays as it was;
 * - changed: what was changed is made on the active kit, where both sides
 *   changed a field the older build's change wins (as for the canvas);
 * - deleted: no kit is active any more; the kits stay.
 */

const EMPTY: AssetNotes = { v: 1, activeBrand: null, sent: null, logoOf: null }

export function readNotes(uid: number): AssetNotes | null {
  try {
    const raw = localStorage.getItem(notesKey(uid))
    const notes = raw ? (JSON.parse(raw) as Partial<AssetNotes>) : null
    if (notes?.v !== 1) return null
    return { ...EMPTY, ...notes }
  } catch {
    return null
  }
}

/** Throws when the browser refuses (full storage): tried again next time. */
function writeNotes(uid: number, notes: AssetNotes) {
  localStorage.setItem(notesKey(uid), JSON.stringify(notes))
}

/** The tone, selling points and notes of an old brand kit, as one description. */
function descriptionOf(b: BrandKit): string {
  const plain = { interpolation: { escapeValue: false } }
  return [
    b.tone && t('Tone: {{text}}', { text: b.tone, ...plain }),
    b.points.length &&
      t('Selling points: {{text}}', { text: b.points.join('；'), ...plain }),
    b.notes,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, DESCRIPTION_MAX)
}

const logoOf = (kit: Kit) =>
  kit.groups.find((g) => g.role === 'logo')?.files[0] ?? null

/** `files` put first in the kit's Logo group (`null`: its first taken out). */
function withLogo(kit: Kit, file: string | null): Kit {
  return {
    ...kit,
    groups: kit.groups.map((g) => {
      if (g.role !== 'logo') return g
      const rest = g.files.filter((f) => f !== file)
      return { ...g, files: file ? [file, ...rest] : rest.slice(1) }
    }),
  }
}

/** An older build's logo taken into the library; null when it is not stored. */
async function takeLogo(uid: number, img: ImageRef) {
  try {
    return await takeIn(uid, { origin: 'picture', img, name: 'Logo' })
  } catch (error) {
    if (error instanceof PictureGone) return null
    throw error
  }
}

/**
 * The brand kit `legacy` as a kit of 我的素材, stored under `id`. When
 * another tab stored it first, its kit stands and the file this tab took
 * in for the logo goes again now (a library file is never swept).
 */
async function adopt(uid: number, legacy: BrandKit, id: string): Promise<Kit> {
  let kit: Kit = {
    ...newKit('brand', id, Date.now()),
    name: legacy.name.slice(0, NAME_MAX),
    description: descriptionOf(legacy),
    brand: { colors: legacy.colors, fonts: legacy.fonts },
  }
  const logo = legacy.logo ? await takeLogo(uid, legacy.logo) : null
  if (logo) kit = withLogo(kit, logo.file.id)
  const extra = logo?.fresh ? logo.file.id : null
  try {
    await createKit(uid, kit)
    return kit
  } catch (error) {
    // Kept when the other tab's kit took the same file.
    if (extra) await deleteFile(uid, extra).catch(() => undefined)
    const taken =
      error instanceof DOMException && error.name === 'ConstraintError'
    const there = taken ? await loadKit(uid, id) : null
    if (!there) throw error
    return there.kit
  }
}

/**
 * The description once an older build changed its tone, selling points or
 * notes from `base` to `theirs`. The key holds only the first
 * BRAND_NOTES_MAX characters of the description (projectionOf); what
 * follows them in `now` stays after the changed text.
 */
function describedAgain(now: string, base: BrandKit, theirs: BrandKit) {
  const was = descriptionOf(base)
  const said = descriptionOf(theirs)
  if (!now.startsWith(was) || now.length === was.length) return said
  // The old dialog trims what it saves: the break where the key was cut.
  const cut = was.slice(was.trimEnd().length)
  return `${said.trimEnd()}${cut}${now.slice(was.length)}`.slice(
    0,
    DESCRIPTION_MAX
  )
}

/** What an older build changed from `base` to `theirs`, made on the active kit. */
async function mergeInto(
  uid: number,
  active: KitRecord,
  base: BrandKit,
  theirs: BrandKit
): Promise<Kit | null> {
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b)
  const brand = { colors: [] as string[], fonts: '', ...active.kit.brand }
  if (!same(theirs.colors, base.colors)) brand.colors = theirs.colors
  if (theirs.fonts !== base.fonts) brand.fonts = theirs.fonts
  let kit: Kit = { ...active.kit, brand }
  if (theirs.name !== base.name) kit.name = theirs.name.slice(0, NAME_MAX)
  // As the old dialog saves them: trimmed, blank selling points dropped.
  const said = (b: BrandKit) => [
    b.tone.trim(),
    b.points.map((p) => p.trim()).filter(Boolean),
    b.notes.trim(),
  ]
  if (!same(said(theirs), said(base))) {
    kit.description = describedAgain(kit.description, base, theirs)
  }
  let logo: Awaited<ReturnType<typeof takeLogo>> = null
  if (theirs.logo?.id !== base.logo?.id) {
    if (!theirs.logo) kit = withLogo(kit, null)
    else {
      logo = await takeLogo(uid, theirs.logo)
      if (logo) kit = withLogo(kit, logo.file.id)
    }
  }
  const saved = await saveKit(uid, kit, active.rev)
  if (saved.ok) return saved.kit
  // Saved by another tab meanwhile: the next run merges again. The logo
  // this tab took in goes now (a library file is never swept).
  if (logo?.fresh) await deleteFile(uid, logo.file.id).catch(() => undefined)
  return null
}

/** The logo copy of what 我的素材 wrote, copied again if an older build deleted it. */
async function keepLogoCopy(uid: number, notes: AssetNotes) {
  const copy = notes.sent?.logo?.id
  if (!copy || !notes.logoOf) return
  if (copy !== adoptedId(notes.logoOf, brandProject(uid))) return
  if (await getImageBlob(copy, 'thumb')) return
  await copyImage(uid, notes.logoOf, copy)
}

async function settle(uid: number) {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(brandKey(uid))
  } catch {
    return
  }
  let stored: unknown = null
  try {
    stored = raw == null ? null : JSON.parse(raw)
  } catch {
    // Unreadable, as older builds read it: no brand kit.
  }
  const theirs = brandOf(stored)
  const notes = readNotes(uid)
  const wrote = notes?.sent == null ? null : JSON.stringify(notes.sent)
  if (notes && raw === wrote) {
    await keepLogoCopy(uid, notes)
  } else if (!theirs) {
    writeNotes(uid, {
      ...(notes ?? EMPTY),
      activeBrand: null,
      sent: null,
      logoOf: null,
    })
  } else {
    const active =
      notes?.activeBrand && notes.sent
        ? await loadKit(uid, notes.activeBrand)
        : null
    const base = brandOf(notes?.sent)
    const kit =
      active && base
        ? await mergeInto(uid, active, base, theirs)
        : await adopt(
            uid,
            theirs,
            notes ? `legacy.${uid}.${hashText(raw ?? '')}` : `legacy.${uid}`
          )
    if (kit) {
      // The key stays as it was written: it is what the older build shows.
      writeNotes(uid, {
        v: 1,
        activeBrand: kit.id,
        sent: stored as BrandKit,
        logoOf: logoOf(kit),
      })
    }
  }
  await restoreKeys(uid)
}

let queue: Promise<unknown> = Promise.resolve()

/** Takes in what was written to the brand kit key; one run at a time per tab. */
export function reconcile(uid: number): Promise<void> {
  const run = queue.then(() => settle(uid))
  queue = run.catch(() => undefined)
  return run
}

/** Writes the brand kit the planner and older builds read; null removes it. */
function writeBrand(uid: number, kit: BrandKit | null) {
  if (kit) localStorage.setItem(brandKey(uid), JSON.stringify(kit))
  else localStorage.removeItem(brandKey(uid))
  if (useBearDrawStore.getState().uid === uid) {
    useBearDrawStore.setState({ brandKit: kit })
  }
}

/** A copy of library file `id` for the brand kit; null when its picture is gone. */
async function logoCopy(uid: number, id: string): Promise<ImageRef | null> {
  const file = (await loadFiles(uid)).find((f) => f.id === id)
  try {
    return file ? await takeOut(uid, file, brandProject(uid)) : null
  } catch (error) {
    if (error instanceof PictureGone) return null
    throw error
  }
}

/**
 * Writes kit `id` (null: none) where the planner reads it, with what the
 * notes say is active, both or neither (full storage). `id` undefined
 * writes the active kit again, unless another tab made another one active
 * meanwhile: that tab writes its own. The logo is a copy, made again only
 * when the first file of the Logo group changed.
 */
async function publish(uid: number, id?: string | null): Promise<void> {
  const notes = readNotes(uid) ?? EMPTY
  const chosen = id === undefined ? notes.activeBrand : id
  const active = chosen ? await loadKit(uid, chosen) : null
  const first = active ? logoOf(active.kit) : null
  const made = notes.sent?.logo
  let logo: ImageRef | null = null
  if (first && made?.id === adoptedId(first, brandProject(uid))) {
    logo = made
  } else if (first) {
    logo = await logoCopy(uid, first)
  }
  const now = readNotes(uid) ?? EMPTY
  if (id === undefined && now.activeBrand !== notes.activeBrand) return
  if (!active) {
    writeNotes(uid, { ...now, activeBrand: null, sent: null, logoOf: null })
    writeBrand(uid, null)
    return
  }
  const sent = projectionOf(active.kit, logo)
  const before = localStorage.getItem(notesKey(uid))
  // Notes first: a tab told of the key reads them already written.
  writeNotes(uid, {
    v: 1,
    activeBrand: active.kit.id,
    sent,
    logoOf: logo ? first : null,
  })
  try {
    writeBrand(uid, sent)
  } catch (error) {
    // The key refused (full storage): the notes go back to match it.
    if (before == null) localStorage.removeItem(notesKey(uid))
    else localStorage.setItem(notesKey(uid), before)
    throw error
  }
}

/** Writes the active brand kit where the planner reads it, after it was saved. */
export function publishBrand(uid: number): Promise<void> {
  return publish(uid)
}

let switches: Promise<unknown> = Promise.resolve()

/**
 * Makes kit `id` the brand kit the planner uses (null: none). One at a
 * time, in the order chosen: the last one chosen stays.
 */
export function setActiveBrand(uid: number, id: string | null): Promise<void> {
  const run = switches.then(() => publish(uid, id))
  switches = run.catch(() => undefined)
  return run
}

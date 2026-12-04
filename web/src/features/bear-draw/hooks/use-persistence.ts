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
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import {
  busyHere,
  findProject,
  useBearDrawStore,
} from '@/stores/bear-draw-store'

import { watchBrand } from '../lib/assets/brand-watch'
import { classicRooms, markMigrated } from '../lib/migrate'
import { scheduleImageSweep } from '../lib/orphan-images'
import {
  mergeOverStored,
  ownChanges,
  rebase,
  sameValue,
  shownAfterMerge,
} from '../lib/project-merge'
import {
  loadProjectRecord,
  loadProjectRecords,
  saveProject,
  settleProject,
  storedForm,
  waitsInMemory,
} from '../lib/storage'
import { announce, listenToOtherTabs, type ProjectNews } from '../lib/tab-sync'
import type { Project } from '../types'

/*
 * Loads this user's projects (copying the classic page's conversations
 * once) and writes every changed project back a moment later, at least
 * every 2 s while the agent works. Saving lives at module level, so work
 * that finishes after the user left the page is still kept. A failed save
 * (usually a full browser storage) is told once and retried after the next
 * save that works.
 *
 * Several tabs can have the page open. A save only lands on the stored
 * version this tab read; when another tab stored a newer one, both sides'
 * changes are merged, or, when they changed the same thing, this tab drops
 * its change and shows the stored project. After every save the other tabs
 * are told, and an idle tab reads the project again.
 */

const SAVE_DELAY = 500
const MAX_WAIT = 2000
const timers = new Map<
  string,
  { t: ReturnType<typeof setTimeout>; since: number }
>()
let unsubscribe: (() => void) | null = null
/** Projects whose last save failed, by id. */
const unsaved = new Set<string>()
/**
 * Projects started on purpose (persistNewProject) and not stored yet: they
 * are written even with nothing made in them, by every try until one works.
 */
const started = new Set<string>()
let warned = false
/** This browser keeps nothing (no IndexedDB): projects last for the visit. */
let storageOff = false
const listeners = new Set<() => void>()

/** Something about saving changed: the status shown follows (watchSaves). */
function told() {
  for (const fn of listeners) fn()
}

/**
 * Where a project's saving is, from the saves themselves: 'saving' while a
 * change waits or is being written, 'failed' when the last write failed,
 * 'off' when this browser stores nothing.
 */
export type SaveState = 'saving' | 'saved' | 'failed' | 'off'

export function saveState(id: string): SaveState {
  if (storageOff) return 'off'
  if (timers.has(id) || writes.has(id)) return 'saving'
  return unsaved.has(id) ? 'failed' : 'saved'
}

/** Calls `fn` whenever saving changes; returns the unwatch. */
export function watchSaves(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Changes not stored yet anywhere: closing the page now would lose them. */
const pending = () =>
  !storageOff && (timers.size > 0 || writes.size > 0 || unsaved.size > 0)

/**
 * What this tab last read or stored of each project: the version, the
 * record as stored, and the object it put in the store for it.
 */
type Base = { rev: number; raw: Project; view: Project }
const bases = new Map<string, Base>()
/** Saves in progress per project; each waits for the one before. */
const writes = new Map<string, Promise<void>>()

function saveFailed(id: string) {
  unsaved.add(id)
  told()
  if (warned) return
  warned = true
  toast.warning(
    t(
      'This browser could not save your latest changes, so they last only until you close the page. Delete old projects to free space.'
    )
  )
}

/** `id` saved: retry the projects whose save failed. */
function savedOk(uid: number, id: string) {
  unsaved.delete(id)
  const s = useBearDrawStore.getState()
  for (const failed of unsaved) {
    const p = s.uid === uid && s.projects.find((x) => x.id === failed)
    // Gone, or another account's: nothing left to save.
    if (!p) unsaved.delete(failed)
    else if (!timers.has(failed)) scheduleSave(uid, p)
  }
  if (!unsaved.size) warned = false
  told()
}

/** A question card left waiting shows the bear waiting, in any tab. */
function syncWaiting(p: Project) {
  const s = useBearDrawStore.getState()
  const waiting = p.messages.some(
    (m) => m.role === 'agent' && m.status === 'waiting'
  )
  const live = s.live[p.id]
  if (waiting && !live) s.setLive(p.id, { phase: 'wait', since: Date.now() })
  if (!waiting && live?.phase === 'wait') s.setLive(p.id, null)
}

/**
 * `view` with the waiting 图像生成器 picture `from` (this tab's project)
 * shows: a request in this tab's memory, which no record holds.
 */
function withOwnWaits(view: Project, from: Project | null): Project {
  const have = new Set(view.scene.items.map((it) => it.id))
  const waits = (from?.scene.items ?? []).filter(
    (it) => waitsInMemory(it) && !have.has(it.id)
  )
  if (!waits.length) return view
  const items = [...view.scene.items, ...waits]
  return { ...view, scene: { ...view.scene, items } }
}

/** Shows the stored copy of a project in this tab, without saving it again. */
function show(id: string, rev: number, record: Project): Project {
  const raw = storedForm(record)
  const view = withOwnWaits(settleProject(raw), findProject(id))
  bases.set(id, { rev, raw, view })
  const s = useBearDrawStore.getState()
  if (findProject(id)) s.updateProject(id, () => view)
  else s.putProject(view)
  syncWaiting(view)
  return view
}

/** Another tab deleted it; a tab still working on it finishes first. */
function deletedElsewhere(id: string, tell: boolean) {
  if (!findProject(id) || busyHere(id)) return
  bases.delete(id)
  useBearDrawStore.getState().removeProject(id)
  if (tell) toast.warning(t('This project was deleted in another tab.'))
}

/** A merged record was stored: show the other tab's changes here too. */
function adoptMerged(
  id: string,
  cur: Project,
  base: Base | undefined,
  record: Project,
  rev: number
) {
  const merged = base ? shownAfterMerge(base.raw, base.view, record) : record
  const view = withOwnWaits(merged, cur)
  bases.set(id, { rev, raw: record, view })
  const latest = findProject(id)
  if (!latest) return
  // Edits made while saving stay; the next save stores them.
  const next = latest === cur ? view : rebase(cur, latest, view)
  useBearDrawStore.getState().updateProject(id, () => next)
}

/**
 * `mine` and the stored copy as one project (mergeOverStored), or null
 * when they can't be merged.
 */
function mergeWithStored(
  base: Base | undefined,
  mine: Project,
  stored: Project
): { project: Project; lost: boolean } | null {
  if (base) return mergeOverStored(base.raw, mine, stored)
  // Never read here (e.g. two tabs copying the same classic conversation).
  return sameValue(mine, stored) ? { project: mine, lost: false } : null
}

/**
 * Some change of this tab's lost to the other tab's change of the same
 * thing; the rest of them merged. `all`: nothing could be merged, the
 * stored copy is shown instead.
 */
function toldLost(all = false) {
  toast.warning(
    all
      ? t(
          'This project was changed in another tab and has been reloaded. Your last change was not saved.'
        )
      : t(
          'This project was also changed in another tab. Where both changed the same thing, that tab’s change was kept; your other changes are kept.'
        )
  )
}

async function write(uid: number, id: string): Promise<void> {
  const cur = findProject(id)
  const base = bases.get(id)
  if (!cur || (!base && !started.has(id) && !madeSomething(cur))) return
  if (base?.view === cur) return
  const mine = storedForm(base ? ownChanges(base.raw, base.view, cur) : cur)
  let record = mine
  let expected = base ? base.rev : null
  let lost = false
  // Another tab may save in between again: a few rounds, then later again.
  for (let round = 0; round < 3; round++) {
    const res = await saveProject(uid, record, expected)
    if (res.ok) {
      started.delete(id)
      if (record === mine) {
        bases.set(id, { rev: res.rev, raw: record, view: cur })
      } else adoptMerged(id, cur, base, record, res.rev)
      announce({ id, rev: res.rev, uid, busy: busyHere(id) })
      if (lost) toldLost()
      return
    }
    if (!res.stored || res.rev == null) {
      deletedElsewhere(id, true)
      return
    }
    const stored = storedForm(res.stored)
    const merged = mergeWithStored(base, mine, stored)
    if (!merged) break
    lost ||= merged.lost
    if (sameValue(merged.project, stored)) {
      // Already stored like this: nothing to write.
      started.delete(id)
      adoptMerged(id, cur, base, merged.project, res.rev)
      if (lost) toldLost()
      return
    }
    record = merged.project
    expected = res.rev
  }
  if (base) {
    // The other tab keeps saving: this tab's change waits for the next try.
    scheduleSave(uid, cur)
    return
  }
  const stored = await loadProjectRecord(id)
  if (!stored) {
    deletedElsewhere(id, true)
    return
  }
  show(id, stored.rev, stored.project)
  toldLost(true)
}

/** Writes the latest copy of `id` once the save of it still running is done. */
function queueWrite(uid: number, id: string): Promise<void> {
  const next = (writes.get(id) ?? Promise.resolve())
    .catch(() => undefined)
    .then(() => write(uid, id))
  writes.set(id, next)
  const forget = () => {
    if (writes.get(id) === next) writes.delete(id)
    told()
  }
  next.then(forget, forget).catch(() => undefined)
  return next
}

function save(uid: number, id: string) {
  queueWrite(uid, id)
    .then(() => savedOk(uid, id))
    .catch(() => saveFailed(id))
}

/**
 * The user made something in a project never stored: a message, an object
 * or a background. One just opened is not worth storing; one stored once
 * always is, even emptied.
 */
const madeSomething = (p: Project) =>
  p.messages.length > 0 ||
  p.scene.items.length > 0 ||
  p.scene.background !== null

function scheduleSave(uid: number, p: Project) {
  const old = timers.get(p.id)
  const since = old?.since ?? Date.now()
  if (old) clearTimeout(old.t)
  const wait = Math.max(
    0,
    Math.min(SAVE_DELAY, MAX_WAIT - (Date.now() - since))
  )
  timers.set(p.id, {
    since,
    t: setTimeout(() => {
      timers.delete(p.id)
      save(uid, p.id)
    }, wait),
  })
  told()
}

/**
 * Writes the project now (⌘S, 重试保存): what waits for its moment, or,
 * after a failed save, the project again.
 */
export function saveNow(id: string) {
  const s = useBearDrawStore.getState()
  if (s.uid == null) return
  const timer = timers.get(id)
  if (timer) clearTimeout(timer.t)
  timers.delete(id)
  if (timer || unsaved.has(id)) save(s.uid, id)
  told()
}

/**
 * A project started on purpose (试用此技能, 开始制作) is written right away,
 * with nothing made in it yet, so a reload a moment later still has it.
 * Resolves once written, or once it could not be (it lasts for the visit).
 */
export async function persistNewProject(id: string): Promise<void> {
  const s = useBearDrawStore.getState()
  if (s.uid == null || storageOff) return
  const timer = timers.get(id)
  if (timer) clearTimeout(timer.t)
  timers.delete(id)
  started.add(id)
  try {
    await queueWrite(s.uid, id)
    savedOk(s.uid, id)
  } catch {
    saveFailed(id)
  }
}

/**
 * Writes everything pending right away: the tab is being hidden or closed,
 * or the change is one a reload a moment later must not lose (the layout).
 */
export function flush() {
  const s = useBearDrawStore.getState()
  if (s.uid == null) return
  for (const [id, timer] of timers) {
    clearTimeout(timer.t)
    save(s.uid, id)
  }
  timers.clear()
  told()
}

/**
 * This tab has a change of the project not stored yet: waiting, being
 * written, or left by a failed write. A stored copy never replaces it; the
 * next save merges the two.
 */
const ownChangeLeft = (id: string) =>
  timers.has(id) || writes.has(id) || unsaved.has(id)

/** Reads a project another tab stored, unless this tab has its own change coming. */
async function reload(uid: number, id: string) {
  const record = await loadProjectRecord(id)
  const s = useBearDrawStore.getState()
  if (s.uid !== uid || ownChangeLeft(id) || busyHere(id)) return
  if (!record) {
    deletedElsewhere(id, false)
    return
  }
  if (record.uid !== uid || bases.get(id)?.rev === record.rev) return
  show(id, record.rev, record.project)
}

function onOtherTab(news: ProjectNews) {
  const s = useBearDrawStore.getState()
  if (!s.loaded || s.uid == null) return
  if (news.uid != null && news.uid !== s.uid) return
  if (news.rev != null && bases.get(news.id)?.rev === news.rev) return
  // A change left by a failed write: try it again now, merged with theirs.
  if (unsaved.has(news.id) && !timers.has(news.id) && !writes.has(news.id)) {
    save(s.uid, news.id)
    return
  }
  // A change of ours still to be saved merges with theirs then, and a
  // reply being written here is not cut off.
  if (ownChangeLeft(news.id) || busyHere(news.id)) return
  if (news.rev == null) {
    deletedElsewhere(news.id, false)
    return
  }
  // Still working there: its pictures would show as lost here. Its last
  // save is announced as not busy.
  if (news.busy) return
  void reload(s.uid, news.id).catch(() => undefined)
}

function watch() {
  if (unsubscribe) return
  unsubscribe = useBearDrawStore.subscribe((state, prev) => {
    // loading a user's projects (or another user's) is not an edit
    if (state.projects === prev.projects || state.uid == null) return
    if (!prev.loaded || state.uid !== prev.uid) return
    const before = new Map(prev.projects.map((p) => [p.id, p]))
    for (const p of state.projects) {
      // a stored copy just shown is not an edit either
      const edited = before.get(p.id) !== p && bases.get(p.id)?.view !== p
      if (edited) scheduleSave(state.uid, p)
      before.delete(p.id)
    }
    // whatever is left was deleted; deleteProject removes its record
    for (const id of before.keys()) {
      const pending = timers.get(id)
      if (pending) clearTimeout(pending.t)
      timers.delete(id)
      unsaved.delete(id)
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
  window.addEventListener('pagehide', flush)
  // Changes not stored yet: the browser asks before the page goes (C-68).
  window.addEventListener('beforeunload', (e) => {
    if (!pending()) return
    e.preventDefault()
    e.returnValue = ''
  })
  listenToOtherTabs(onOtherTab)
}

export type LoadState = 'loading' | 'ready' | 'unavailable'

export function useBearDrawPersistence(uid: number | undefined): LoadState {
  const loadedUid = useBearDrawStore((s) => (s.loaded ? s.uid : null))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!uid) return
    watch()
    const s = useBearDrawStore.getState()
    if (s.loaded && s.uid === uid) return
    let cancelled = false
    const load = async () => {
      const records = await loadProjectRecords(uid)
      const have = new Set(records.map((r) => r.project.id))
      const copies = (await classicRooms(uid)).filter((p) => !have.has(p.id))
      if (cancelled) return
      // Storage works (again): a load that failed before turned saving off.
      storageOff = false
      setFailed(false)
      told()
      bases.clear()
      const projects = records.map((r) => {
        const raw = storedForm(r.project)
        const view = settleProject(raw)
        bases.set(view.id, { rev: r.rev, raw, view })
        return view
      })
      const store = useBearDrawStore.getState()
      store.init(uid, [...projects, ...copies])
      // A card left waiting before the reload still waits for the user.
      for (const p of projects) {
        const waiting = p.messages.some(
          (m) => m.role === 'agent' && m.status === 'waiting'
        )
        if (waiting) store.setLive(p.id, { phase: 'wait', since: Date.now() })
      }
      // A copy that can't be written (full storage) stays for this visit and
      // is copied again next time; the projects already loaded are kept.
      const saved = await Promise.allSettled(
        copies.map((p) => queueWrite(uid, p.id))
      )
      if (saved.every((r) => r.status === 'fulfilled')) markMigrated(uid)
    }
    load().catch(() => {
      if (cancelled) return
      // no IndexedDB (some private windows): projects last for this visit
      storageOff = true
      told()
      setFailed(true)
      useBearDrawStore.getState().init(uid, [])
    })
    return () => {
      cancelled = true
    }
  }, [uid])

  const ready = loadedUid === uid && !failed
  useEffect(() => {
    if (!ready || !uid) return
    const stopSweep = scheduleImageSweep(uid)
    const stopBrand = watchBrand(uid)
    return () => {
      stopSweep()
      stopBrand()
    }
  }, [ready, uid])

  if (failed) return 'unavailable'
  return loadedUid === uid ? 'ready' : 'loading'
}

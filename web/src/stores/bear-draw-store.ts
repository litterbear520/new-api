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
import { create } from 'zustand'

import { DEFAULT_PREFS, STORAGE_KEYS } from '@/features/bear-draw/constants'
import type {
  Attachment,
  BrandKit,
  LiveState,
  Prefs,
  Project,
  Ratio,
  Skill,
} from '@/features/bear-draw/types'

/*
 * State of the drawing page (the design agent). Projects are written to
 * IndexedDB by features/bear-draw/hooks/use-persistence.ts; the agent and
 * the pictures run in features/bear-draw/lib/engine and keep going when the
 * user leaves the page, so this store is global.
 */

/** A message composed on the home page, sent once its project opens. */
export type Draft = {
  text: string
  refs: Attachment[]
  skillId?: string
  presetId?: string
  presetTitle?: string
  /** The ratio picked for this message; left out when the planner chooses. */
  ratio?: Ratio
}

type State = {
  uid: number | null
  loaded: boolean
  /** Newest first. */
  projects: Project[]
  /** Work in progress per project id (memory only). */
  live: Record<string, LiveState>
  /**
   * Image requests this tab has under way per project id (memory only):
   * the chat's pictures, queued or drawing, and the 图像生成器's alike.
   */
  drawing: Record<string, number>
  prefs: Prefs
  brandKit: BrandKit | null
  mySkills: Skill[]
  favorites: string[]
  draft: Draft | null
}

type Actions = {
  init: (uid: number, projects: Project[]) => void
  putProject: (p: Project) => void
  updateProject: (id: string, fn: (p: Project) => Project) => void
  removeProject: (id: string) => void
  setLive: (id: string, live: LiveState | null) => void
  /** One image request of project `id` starts (+1) or ends (-1). */
  countDrawing: (id: string, by: 1 | -1) => void
  setPrefs: (patch: Partial<Prefs>) => void
  setBrandKit: (kit: BrandKit | null) => void
  /** False when the browser could not keep it; nothing changes then. */
  putMySkill: (skill: Skill) => boolean
  removeMySkill: (id: string) => void
  toggleFavorite: (skillId: string) => void
  setDraft: (draft: Draft | null) => void
}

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

/** Planners that were the page's default at some time. */
const WAS_DEFAULT_BRAIN = new Set(['gpt-6-luna', DEFAULT_PREFS.brain])
const EFFORT_IDS = new Set<unknown>(['low', 'medium', 'high', 'xhigh'])

export function readPrefs(): Prefs {
  const saved = readJson(STORAGE_KEYS.prefs) as Partial<Prefs> | null
  const p = { ...DEFAULT_PREFS, ...saved }
  // Prefs saved before 「最新」 existed have no `auto`. A planner someone
  // picked by hand stays theirs; the defaults of then were nobody's pick,
  // and follow the page.
  const pickedBefore =
    saved != null &&
    saved.auto == null &&
    typeof saved.brain === 'string' &&
    !WAS_DEFAULT_BRAIN.has(saved.brain)
  const auto = p.auto !== false && !pickedBefore
  return {
    auto,
    brain:
      !auto && typeof p.brain === 'string' && p.brain
        ? p.brain
        : DEFAULT_PREFS.brain,
    effort: EFFORT_IDS.has(p.effort) ? p.effort : DEFAULT_PREFS.effort,
    brand: p.brand !== false,
  }
}

const byNewest = (a: Project, b: Project) => b.updatedAt - a.updatedAt

export const useBearDrawStore = create<State & Actions>()((set, get) => ({
  uid: null,
  loaded: false,
  projects: [],
  live: {},
  drawing: {},
  prefs: readPrefs(),
  brandKit: null,
  mySkills: [],
  favorites: [],
  draft: null,

  init: (uid, projects) =>
    set({
      uid,
      loaded: true,
      projects: [...projects].sort(byNewest),
      brandKit:
        (readJson(userKey(STORAGE_KEYS.brand, uid)) as BrandKit) ?? null,
      mySkills: (readJson(userKey(STORAGE_KEYS.skills, uid)) as Skill[]) ?? [],
      favorites:
        (readJson(userKey(STORAGE_KEYS.favorites, uid)) as string[]) ?? [],
    }),

  putProject: (p) =>
    set((s) => ({
      projects: [p, ...s.projects.filter((x) => x.id !== p.id)].sort(byNewest),
    })),

  updateProject: (id, fn) =>
    set((s) => {
      let changed = false
      const projects = s.projects.map((p) => {
        if (p.id !== id) return p
        const next = fn(p)
        if (next !== p) changed = true
        return next
      })
      return changed ? { projects: projects.sort(byNewest) } : s
    }),

  removeProject: (id) =>
    set((s) => {
      const live = { ...s.live }
      delete live[id]
      return { projects: s.projects.filter((p) => p.id !== id), live }
    }),

  setLive: (id, value) =>
    set((s) => {
      const live = { ...s.live }
      if (value) live[id] = value
      else delete live[id]
      return { live }
    }),

  countDrawing: (id, by) =>
    set((s) => {
      const drawing = { ...s.drawing }
      const n = (drawing[id] ?? 0) + by
      if (n > 0) drawing[id] = n
      else delete drawing[id]
      return { drawing }
    }),

  setPrefs: (patch) => {
    const prefs = { ...get().prefs, ...patch }
    if (patch.auto === true) {
      prefs.brain = DEFAULT_PREFS.brain
    } else if (patch.brain != null) {
      // a planner picked by hand
      prefs.auto = false
    }
    writeJson(STORAGE_KEYS.prefs, prefs)
    set({ prefs })
  },

  setBrandKit: (kit) => {
    writeJson(userKey(STORAGE_KEYS.brand, get().uid), kit)
    set({ brandKit: kit })
  },

  putMySkill: (skill) => {
    const mySkills = [skill, ...get().mySkills.filter((s) => s.id !== skill.id)]
    // A skill can be 200 KB: without this the import looks done and is
    // gone after a reload.
    if (!writeJson(userKey(STORAGE_KEYS.skills, get().uid), mySkills)) {
      return false
    }
    set({ mySkills })
    return true
  },

  removeMySkill: (id) => {
    const mySkills = get().mySkills.filter((s) => s.id !== id)
    writeJson(userKey(STORAGE_KEYS.skills, get().uid), mySkills)
    set({ mySkills })
  },

  toggleFavorite: (skillId) => {
    const favs = get().favorites
    const favorites = favs.includes(skillId)
      ? favs.filter((x) => x !== skillId)
      : [skillId, ...favs]
    writeJson(userKey(STORAGE_KEYS.favorites, get().uid), favorites)
    set({ favorites })
  },

  setDraft: (draft) => set({ draft }),
}))

/**
 * This tab is working on project `id` (on any project, without one): its
 * agent, unless it waits for the user, or an image request. While it is,
 * another tab's save of the project is not read in (use-persistence.ts)
 * and closing the page asks first (use-alerts.ts).
 */
export function busyHere(id?: string): boolean {
  const s = useBearDrawStore.getState()
  const ids =
    id == null ? [...Object.keys(s.live), ...Object.keys(s.drawing)] : [id]
  return ids.some(
    (x) =>
      (s.drawing[x] ?? 0) > 0 ||
      (s.live[x] != null && s.live[x].phase !== 'wait')
  )
}

export function findProject(id: string | null | undefined): Project | null {
  if (!id) return null
  return useBearDrawStore.getState().projects.find((p) => p.id === id) ?? null
}

let seq = 0
/** Short unique ids for projects, messages, parts and canvas nodes. */
export function newId(prefix: string): string {
  seq = (seq + 1) % 1296
  return `${prefix}${Date.now().toString(36)}${seq.toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 5)}`
}

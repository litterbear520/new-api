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
import type {
  CanvasGroup,
  CanvasNode,
  ImageItem,
  Item,
  Message,
  NodeStatus,
  Part,
  Project,
  Rect01,
  Scene,
} from '../types'
import { images, updateImage } from './canvas-model'
import { adjustmentsOf, keptAdjustments } from './scene/adjustments'
import { cropIn } from './scene/look'
import { legacyFromScene, sceneFromLegacy } from './scene/migrate'
import { validCrop } from './scene/ops'
import { sanitizeScene } from './scene/sanitize'
import { settleScene } from './scene/settle'
import { announce } from './tab-sync'

/*
 * Projects live only in this browser (IndexedDB `xiaoxiong-design`, one
 * record per project, tagged with the user id). Pictures stay in the
 * classic page's image store (features/draw/lib/storage.ts), so projects
 * copied from the classic page share them instead of duplicating blobs.
 * Each record carries a version (`rev`), raised by every save, so a tab
 * never overwrites what another tab stored after it last read the project.
 */

const DB_NAME = 'xiaoxiong-design'
const PROJECTS = 'projects'

/**
 * A record as stored. `rev` is missing on records stored before versions
 * were kept (0). Records from before the scene have groups and nodes
 * instead; newer ones keep those next to the scene, written from it, so
 * an older build can still open them (saveProject).
 */
type StoredProject = Omit<Project, 'scene'> & {
  uid: number
  rev?: number
  scene?: unknown
  /**
   * A checksum of the groups and nodes written with the scene. An older
   * build keeps the scene as it found it and writes its changes into groups
   * and nodes, so they no longer match it once it changed the canvas.
   */
  legacySum?: string
  groups?: unknown
  nodes?: unknown
}

/** A project as stored (not settled), with its version. */
export type ProjectRecord = { project: Project; rev: number; uid: number }

export type SaveResult =
  | { ok: true; rev: number }
  /** Stored by another tab since: its copy (null when deleted) and version. */
  | { ok: false; stored: Project | null; rev: number | null }

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'))
      return
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.addEventListener('upgradeneeded', () => {
      req.result
        .createObjectStore(PROJECTS, { keyPath: 'id' })
        .createIndex('uid', 'uid')
    })
    req.addEventListener('success', () => resolve(req.result))
    req.addEventListener('error', () =>
      reject(req.error ?? new Error('IndexedDB open failed'))
    )
  })
  dbPromise.catch(() => {
    dbPromise = null
  })
  return dbPromise
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.addEventListener('success', () => resolve(req.result))
    req.addEventListener('error', () =>
      reject(req.error ?? new Error('IndexedDB request failed'))
    )
  })
}

function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => resolve())
    tx.addEventListener('error', () =>
      reject(tx.error ?? new Error('IndexedDB write failed'))
    )
    tx.addEventListener('abort', () =>
      reject(tx.error ?? new Error('IndexedDB write aborted'))
    )
  })
}

function settlePart(part: Part): Part {
  if (part.type === 'status' && part.live) return { ...part, live: false }
  if (part.type === 'text' && part.streaming) {
    return { ...part, streaming: false }
  }
  if (part.type === 'progress') {
    const busy = part.items.some(
      (it) => it.status === 'drawing' || it.status === 'queued'
    )
    if (!busy) return part
    return {
      ...part,
      items: part.items.map((it) => {
        // A picture still drawing when the page closed never arrives (and
        // was billed); one still waiting for a slot was never sent.
        if (it.status === 'drawing') return { ...it, status: 'lost' as const }
        if (it.status === 'queued') return { ...it, status: 'stopped' as const }
        return it
      }),
    }
  }
  return part
}

/**
 * Work that was running when the page closed can't come back: the agent's
 * reply stops where it was, drawing pictures are lost, queued ones were
 * never sent. Question cards and plans still wait for the user.
 */
export function settleProject(p: Project): Project {
  let changed = false
  const messages = p.messages.map((m): Message => {
    if (m.role !== 'agent') return m
    const parts = m.parts.map(settlePart)
    const partsChanged = parts.some((x, i) => x !== m.parts[i])
    if (m.status !== 'running') {
      // A stopped or finished message can still hold pictures that were
      // drawing (after ■, or a retry) when the page closed.
      if (!partsChanged) return m
      changed = true
      return { ...m, parts }
    }
    changed = true
    const drew = m.parts.some((x) => x.type === 'progress')
    if (m.mode === 'agent' && !drew) {
      // Cut off while thinking: offer 重试这一步.
      return {
        ...m,
        parts: [
          ...parts,
          {
            id: `lost-${m.id}`,
            type: 'error',
            kind: 'network',
            message: 'The page was closed before this step finished.',
          },
        ],
        status: 'error',
        endedAt: m.endedAt ?? Date.now(),
      }
    }
    return { ...m, parts, status: 'lost', endedAt: m.endedAt ?? Date.now() }
  })
  const stoppedNodes = new Set<string>()
  for (const m of messages) {
    if (m.role !== 'agent') continue
    for (const part of m.parts) {
      if (part.type !== 'progress') continue
      for (const it of part.items) {
        if (it.status === 'stopped') stoppedNodes.add(it.nodeId)
      }
    }
  }
  let scene = p.scene
  for (const it of images(p.scene)) {
    if (it.status !== 'pending') continue
    const status = stoppedNodes.has(it.id) ? 'stopped' : 'failed'
    scene = updateImage(scene, it.id, (x) => ({ ...x, status }))
  }
  if (scene !== p.scene) changed = true
  return changed ? { ...p, messages, scene } : p
}

/**
 * A waiting 图像生成器 picture: one request in the memory of the tab that
 * sent it, which no record holds. It is stored first once it is drawn.
 */
export const waitsInMemory = (it: Item): it is ImageItem =>
  it.kind === 'image' && it.status === 'pending' && it.meta.generator === true

/**
 * The project as it is stored, without what lasts only in a tab's memory.
 * A record from before this rule loses its waiting 图像生成器 picture when
 * read: that request died with its page.
 */
export function storedForm(p: Project): Project {
  const keep = p.scene.items.filter((it) => !waitsInMemory(it))
  if (keep.length === p.scene.items.length) return p
  return { ...p, scene: { ...p.scene, items: keep } }
}

type Fields = Record<string, unknown>

const isFields = (v: unknown): v is Fields =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isPixels = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0
const isSize = (v: unknown): v is { w: number; h: number } =>
  isFields(v) && isPixels(v.w) && isPixels(v.h)

const STATUSES: ReadonlySet<unknown> = new Set<NodeStatus>([
  'pending',
  'ready',
  'failed',
  'stopped',
])

const isText = (v: unknown) => typeof v === 'string'
const isFlag = (v: unknown) => typeof v === 'boolean'
const isNumber = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const isRect = (v: unknown) =>
  isFields(v) && [v.x, v.y, v.w, v.h].every(isNumber)

/** How far outside the file a stored crop may reach and still be taken in. */
const CROP_SLACK = 1e-9

/**
 * A crop a hair outside the file, as float arithmetic left some before
 * crops were kept inside it (look.ts cropIn): taken back in.
 */
function cropNear(v: unknown): Rect01 | undefined {
  if (!isRect(v)) return undefined
  const r = v as Rect01
  const near =
    r.x >= -CROP_SLACK &&
    r.y >= -CROP_SLACK &&
    r.x + r.w <= 1 + CROP_SLACK &&
    r.y + r.h <= 1 + CROP_SLACK
  const fixed = cropIn(r)
  return near && validCrop(fixed) ? fixed : undefined
}

/**
 * A field's check, and the value it takes when it is missing or fails it;
 * a field with no value to take (none, or undefined) is dropped instead.
 */
type Rule = [ok: (v: unknown) => boolean, or?: (x: Fields) => unknown]

const BASE: Record<string, Rule> = {
  frameId: [isText],
  rotation: [isNumber],
  hidden: [isFlag],
  locked: [isFlag],
  label: [isText],
}

/** The fields each kind the page knows reads (the box: sanitizeScene). */
const RULES = new Map<unknown, Record<string, Rule>>([
  [
    'image',
    {
      label: [isText, () => ''],
      status: [(v) => STATUSES.has(v), (x) => (x.img ? 'ready' : 'failed')],
      // A bad pixel size: the stored picture's, else the box's, else 1024
      // as the old canvas read a missing one.
      natural: [
        isSize,
        (x) => {
          const { w, h } = [x.img, x].find(isSize) ?? { w: 1024, h: 1024 }
          return { w, h }
        },
      ],
      meta: [isFields, () => ({})],
      img: [(v) => isFields(v) && isText(v.id)],
      sized: [isFlag],
      flipX: [isFlag],
      flipY: [isFlag],
      // A part of the picture with some area: anything else shows nothing.
      crop: [
        (v) => isRect(v) && validCrop(v as Rect01),
        (x) => cropNear(x.crop),
      ],
      // 调色: sliders this build does not know, or values out of range, go.
      adjustments: [keptAdjustments, (x) => adjustmentsOf(x.adjustments)],
    },
  ],
  [
    'frame',
    {
      title: [isText],
      subtitle: [isText],
      platform: [isText],
      layoutMode: [(v) => v === 'auto' || v === 'manual'],
      // Stored before frames kept it: what Delete went by then, the layout.
      origin: [
        (v) => v === 'set' || v === 'user',
        (x) => (x.layoutMode === 'auto' ? 'set' : 'user'),
      ],
      fixedWidth: [isFlag],
      fixedHeight: [isFlag],
      aspectLocked: [isFlag],
      layoutPreset: [isText],
      color: [isText],
      strokeColor: [isText],
    },
  ],
  [
    'group',
    {
      // Not a part of the place with some area, or no layer keeping it:
      // the group takes its box.
      slot: [
        (v) =>
          isFields(v) && isText(v.id) && isRect(v) && validCrop(v as Rect01),
      ],
    },
  ],
  [
    'text',
    {
      text: [isText, () => ''],
      size: [isPixels, () => 32],
      font: [isText],
      color: [isText, () => '#222222'],
    },
  ],
  [
    'shape',
    {
      shape: [(v) => v === 'ellipse'],
      color: [isText, () => '#e2e1de'],
      strokeColor: [isText],
      text: [isText],
    },
  ],
  ['line', { color: [isText, () => '#393939'] }],
])

/**
 * A stored canvas object, or null when it is none this page knows (no id,
 * another kind). A field it reads that is missing or of the wrong type
 * gets a stand-in, or goes when the field may be left out, so the code
 * past this point can trust the types.
 */
function storedItem(x: unknown): Item | null {
  if (!isFields(x) || !isText(x.id)) return null
  const rules = RULES.get(x.kind)
  if (!rules) return null
  let out: Fields | null = null
  for (const [k, [ok, or]] of Object.entries({ ...BASE, ...rules })) {
    const v = x[k]
    if (v === undefined ? !or : ok(v)) continue
    const fixed = or?.(x)
    if (v === undefined && fixed === undefined) continue
    out ??= { ...x }
    if (fixed === undefined) delete out[k]
    else out[k] = fixed
  }
  return (out ?? x) as Item
}

/** A stored scene, or null when there is none to use. */
function sceneOf(stored: unknown): Scene | null {
  if (!isFields(stored) || !Array.isArray(stored.items)) return null
  const items = stored.items.flatMap((x) => storedItem(x) ?? [])
  // Nothing left of what was there: the frames and nodes still hold it.
  if (!items.length && stored.items.length) return null
  const bg = typeof stored.background === 'string' ? stored.background : null
  return { v: 2, background: bg, items }
}

/**
 * Frames and pictures stored before the scene, without what can't be read;
 * the objects they become get the same repairs as a stored scene's.
 */
function legacyOf(groups: unknown, nodes: unknown): Scene {
  const list = (v: unknown, ok: (x: Fields) => boolean) =>
    Array.isArray(v) ? v.filter((x) => isFields(x) && ok(x)) : []
  const scene = sceneFromLegacy(
    list(
      groups,
      (g) => typeof g.id === 'string' && Array.isArray(g.children)
    ) as CanvasGroup[],
    list(nodes, (n) => typeof n.id === 'string') as CanvasNode[]
  )
  return { ...scene, items: scene.items.flatMap((x) => storedItem(x) ?? []) }
}

/** A checksum of the groups and nodes as stored. */
function legacySum(groups: unknown, nodes: unknown): string {
  const text = JSON.stringify([groups, nodes])
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  }
  return `${(h >>> 0).toString(36)}.${text.length}`
}

/**
 * The record as a project: its scene, or, for a record from before the
 * scene, its frames and pictures as one (the same for every tab). When an
 * older build changed the groups and nodes since, its changes are made on
 * the scene.
 */
async function toRecord(row: StoredProject): Promise<ProjectRecord> {
  const { uid, rev, scene, legacySum: sum, groups, nodes, ...rest } = row
  const stored = sceneOf(scene)
  let read = stored ?? legacyOf(groups, nodes)
  // No checksum: nothing wrote the groups and nodes from this scene.
  if (stored && sum !== undefined && sum !== legacySum(groups, nodes)) {
    const mine = sanitizeScene(stored, Infinity)
    const { withLegacyChanges } = await import('./legacy-changes')
    read = withLegacyChanges(mine, legacyOf(groups, nodes))
  }
  // Pictures past the editing limit stay: they were drawn or uploaded.
  const safe = settleScene(sanitizeScene(read, Infinity))
  return { project: { ...rest, scene: safe }, rev: rev ?? 0, uid }
}

/** This user's projects as stored, newest first. */
export async function loadProjectRecords(
  uid: number
): Promise<ProjectRecord[]> {
  const db = await openDb()
  const tx = db.transaction(PROJECTS, 'readonly')
  const rows = (await done(
    tx.objectStore(PROJECTS).index('uid').getAll(uid)
  )) as StoredProject[]
  return (await Promise.all(rows.map(toRecord))).sort(
    (a, b) => b.project.updatedAt - a.project.updatedAt
  )
}

export async function loadProjects(uid: number): Promise<Project[]> {
  return (await loadProjectRecords(uid)).map((r) => settleProject(r.project))
}

/** One stored project, or null when there is none. */
export async function loadProjectRecord(
  id: string
): Promise<ProjectRecord | null> {
  const db = await openDb()
  const tx = db.transaction(PROJECTS, 'readonly')
  const row = (await done(tx.objectStore(PROJECTS).get(id))) as
    | StoredProject
    | undefined
  return row ? toRecord(row) : null
}

/** Every stored project of every account on this browser, as stored. */
export async function allProjectRecords(): Promise<unknown[]> {
  const db = await openDb()
  const tx = db.transaction(PROJECTS, 'readonly')
  return (await done(tx.objectStore(PROJECTS).getAll())) as unknown[]
}

/**
 * The version a save based on `expected` gets, or null when the stored
 * record is not the one that save was based on (`expected` null: a project
 * never stored before).
 */
export function nextRev(
  stored: { rev?: number } | undefined,
  expected: number | null
): number | null {
  if (!stored) return expected === null ? 1 : null
  const rev = stored.rev ?? 0
  return expected === rev ? rev + 1 : null
}

/**
 * Stores `p` (its storedForm) if the stored record is still version
 * `expected`; otherwise changes nothing and hands back the stored copy.
 * Reading and writing happen in one transaction, so two tabs can't both
 * pass the check.
 */
export async function saveProject(
  uid: number,
  p: Project,
  expected: number | null
): Promise<SaveResult> {
  const db = await openDb()
  const tx = db.transaction(PROJECTS, 'readwrite')
  const store = tx.objectStore(PROJECTS)
  let result = null as SaveResult | null
  // Read in the transaction, made a project after it (that may load code).
  let newer: StoredProject | undefined
  const kept = storedForm(p)
  const read = store.get(p.id)
  read.addEventListener('success', () => {
    const row = read.result as StoredProject | undefined
    const rev = nextRev(row, expected)
    if (rev != null) {
      const { groups, nodes } = legacyFromScene(kept.scene)
      store.put({
        ...kept,
        groups,
        nodes,
        legacySum: legacySum(groups, nodes),
        uid,
        rev,
      } satisfies StoredProject)
      result = { ok: true, rev }
      return
    }
    newer = row
    result = { ok: false, stored: null, rev: null }
  })
  await committed(tx)
  if (!result) throw new Error('IndexedDB read failed')
  if (!newer) return result
  return {
    ok: false,
    stored: (await toRecord(newer)).project,
    rev: newer.rev ?? 0,
  }
}

/** Rejects only when a stored record could not be deleted. */
export async function removeProjectRecord(id: string): Promise<void> {
  // No IndexedDB here (some private windows): nothing was ever stored.
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  const tx = db.transaction(PROJECTS, 'readwrite')
  tx.objectStore(PROJECTS).delete(id)
  await committed(tx)
  announce({ id, rev: null })
}

/** Every stored picture a project refers to. */
export function imageIdsOf(p: Project): Set<string> {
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
export async function storedImageIds(uid: number): Promise<Set<string>> {
  const ids = new Set<string>()
  for (const p of await loadProjects(uid)) {
    for (const id of imageIdsOf(p)) ids.add(id)
  }
  return ids
}

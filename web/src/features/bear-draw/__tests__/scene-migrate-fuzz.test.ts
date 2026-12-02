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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { imagesIn } from '../lib/canvas-model'
import { loadProjectRecord } from '../lib/storage'
import type { CanvasGroup, CanvasNode, Scene } from '../types'
import { cleanUp, drawnBox, showScene } from './canvas-fixture'
import { fakeIndexedDb, type Row } from './fake-indexed-db'
import { liveCanvas, type LiveInput } from './live-canvas.fixture'

/*
 * Random records from before the scene, opened by the old canvas of the
 * live build and by this build (storage, scene, the canvas shown from it):
 * every frame and picture in the same place at the same size, and opening
 * the canvas changes nothing that would be written back.
 */

const rows = new Map<string, Row>()

vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/draw/lib/storage', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/storage')>()),
  loadRooms: vi.fn(async () => []),
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
vi.stubGlobal(
  'BroadcastChannel',
  class {
    addEventListener() {}
    postMessage() {}
    close() {}
  }
)

vi.stubGlobal('indexedDB', fakeIndexedDb(rows))

afterEach(cleanUp)
beforeEach(() => rows.clear())

type Shown = Record<string, unknown>

/** Where the live build's canvas showed every frame and picture. */
function shownByLive(input: LiveInput): Shown {
  const live = liveCanvas(input)
  const out: Shown = {}
  for (const g of live.frames()) {
    const n = live.getNode(g.id)
    if (n?.type !== 'group') continue
    const kids = n.children.join(',')
    out[`G:${g.id}`] = { x: n.x, y: n.y, w: n.w, h: n.h, kids }
  }
  for (const i of live.pictures()) {
    const n = live.getNode(i.id)
    if (n?.type !== 'image') continue
    out[`I:${i.id}`] = { x: n.x, y: n.y, w: n.dw, h: n.dh, frame: n.groupId }
  }
  return out
}

/** Where this canvas draws them; and whether showing it sent any edit. */
function shownByCanvas(scene: Scene): { shown: Shown; edited: boolean } {
  const { cv, edits } = showScene(scene)
  const shown: Shown = {}
  for (const it of scene.items) {
    const box = drawnBox(cv, it.id)
    if (!box) continue
    if (it.kind === 'frame') {
      const kids = imagesIn(scene, it.id)
        .map((c) => c.id)
        .join(',')
      shown[`G:${it.id}`] = { ...box, kids }
    } else {
      shown[`I:${it.id}`] = { ...box, frame: it.frameId ?? null }
    }
  }
  cleanUp()
  return { shown, edited: edits.length > 0 }
}

/** What the live build handed its canvas, word for word (projectToState). */
function liveState(groups: CanvasGroup[], nodes: CanvasNode[]): LiveInput {
  return {
    groups: groups.map((g) => ({
      id: g.id,
      title: g.title,
      subtitle: g.subtitle ?? '',
      x: g.x,
      y: g.y,
      children: [...g.children],
    })),
    images: nodes.map((n) => ({
      id: n.id,
      groupId: n.groupId,
      w: n.w,
      h: n.h,
      dw: n.dw,
      x: n.x,
      y: n.y,
    })),
  }
}

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Pools = {
  size: unknown[]
  dw: unknown[]
  pos: unknown[]
}
const TAME: Pools = {
  size: [800, 1024, 1536, 3000, 640, 777, 2048, 5000, 300],
  dw: [undefined, undefined, undefined, 333, 901.7, 2600, 120],
  pos: [undefined, undefined, null, 0, -900.5, 5000, 123.25],
}
const WILD: Pools = {
  size: [...TAME.size, 0, undefined, null, 0.5],
  dw: [...TAME.dw, 0, null],
  pos: TAME.pos,
}
const NEG: Pools = {
  size: [...TAME.size, -5],
  dw: [...TAME.dw, -100],
  pos: TAME.pos,
}

function sample(
  seed: number,
  pools: Pools,
  dupes: boolean
): { groups: CanvasGroup[]; nodes: CanvasNode[] } {
  const r = rng(seed)
  const pick = <T>(a: T[]): T => a[Math.floor(r() * a.length)]
  const ng = Math.floor(r() * 4)
  const nn = Math.floor(r() * 9)
  const gids = Array.from({ length: ng }, (_, i) => `g${i}`)
  const nids = Array.from({ length: nn }, (_, i) => `n${i}`)
  const nodes = nids.map((id) => ({
    id,
    groupId: r() < 0.6 && ng ? pick([...gids, 'gone']) : null,
    status: 'ready',
    img: { id: `img-${id}`, w: 800, h: 800 },
    w: pick(pools.size),
    h: pick(pools.size),
    dw: pick(pools.dw),
    x: pick(pools.pos),
    y: pick(pools.pos),
    label: id,
    meta: {},
  }))
  const groups = gids.map((id) => {
    const children = nodes
      .filter((n) => (n.groupId === id ? r() < 0.8 : r() < 0.1))
      .map((n) => n.id)
    if (r() < 0.2) children.push('nope')
    if (r() < 0.3) children.reverse()
    return {
      id,
      title: id,
      subtitle: `${children.length} · 淘宝`,
      x: pick(pools.pos),
      y: pick(pools.pos),
      children,
    }
  })
  if (dupes && ng && r() < 0.5) {
    const g = pick(groups)
    groups.push({
      ...g,
      x: pick(pools.pos),
      y: pick(pools.pos),
      children: nn ? [pick(nids)] : [],
    })
  }
  if (dupes && nn && r() < 0.5) {
    const n = pick(nodes)
    nodes.push({ ...n, w: pick(pools.size), groupId: ng ? pick(gids) : null })
  }
  return { groups: groups as CanvasGroup[], nodes: nodes as CanvasNode[] }
}

/** A record without the fields that do not move anything, for a report. */
const brief = (groups: CanvasGroup[], nodes: CanvasNode[]) =>
  JSON.stringify({
    groups,
    nodes: nodes.map(({ id, groupId, w, h, dw, x, y }) => ({
      id,
      groupId,
      w,
      h,
      dw,
      x,
      y,
    })),
  })

/** The seeds whose pictures differ from the live canvas, or change on opening the canvas. */
async function run(pools: Pools, dupes: boolean, count: number) {
  const differ: string[] = []
  const rewritten: string[] = []
  for (let seed = 1; seed <= count; seed++) {
    const { groups, nodes } = sample(seed, pools, dupes)
    const old = shownByLive(liveState(groups, nodes))
    rows.set('p', {
      id: 'p',
      uid: 1,
      rev: 1,
      title: 't',
      createdAt: 1,
      updatedAt: 1,
      cost: 0,
      messages: [],
      transcript: [],
      groups,
      nodes,
      camera: null,
    })
    const rec = await loadProjectRecord('p')
    if (!rec) throw new Error('not stored')
    const project = rec.project
    const { shown: now, edited } = shownByCanvas(project.scene)
    const diffs: string[] = []
    for (const k of new Set([...Object.keys(old), ...Object.keys(now)])) {
      const a = JSON.stringify(old[k])
      const b = JSON.stringify(now[k])
      if (a !== b) diffs.push(`${k}: live ${a} | scene ${b}`)
    }
    // The scene itself too: export and the planner read it, not the canvas.
    for (const it of project.scene.items) {
      const o = old[`${it.kind === 'frame' ? 'G' : 'I'}:${it.id}`] as
        | { x: number; y: number; w: number; h: number }
        | undefined
      if (o && (o.x !== it.x || o.y !== it.y || o.w !== it.w || o.h !== it.h)) {
        diffs.push(
          `item ${it.id}: live ${JSON.stringify(o)} | scene ${JSON.stringify([it.x, it.y, it.w, it.h])}`
        )
      }
    }
    if (diffs.length) {
      differ.push(
        `seed ${seed} ${brief(groups, nodes)}\n  ${diffs.slice(0, 3).join('\n  ')}`
      )
    }
    if (edited) rewritten.push(`seed ${seed} ${brief(groups, nodes)}`)
  }
  return { differ, rewritten }
}

describe('random old records open as the live build showed them', () => {
  test.each([
    ['tame records (no repeats, sane numbers)', TAME, false],
    ['tame numbers with repeated ids', TAME, true],
    ['missing and zero sizes', WILD, false],
  ] as const)('%s', async (_name, pools, dupes) => {
    const { differ, rewritten } = await run(pools, dupes, 400)
    expect(differ, differ.slice(0, 2).join('\n')).toEqual([])
    expect(rewritten, rewritten.slice(0, 2).join('\n')).toEqual([])
  })

  test('negative sizes (no build writes them) open, and opening changes nothing', async () => {
    // The live canvas keeps a negative size; the scene shows such a picture
    // 1 unit wide instead, so only opening is checked.
    const { rewritten } = await run(NEG, false, 100)
    expect(rewritten, rewritten.slice(0, 2).join('\n')).toEqual([])
  })
})

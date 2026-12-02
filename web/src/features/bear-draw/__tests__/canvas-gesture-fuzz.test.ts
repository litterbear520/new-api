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
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import {
  addFrame,
  appendImages,
  deleteImage,
  frames,
  images,
  imagesIn,
  orderFrame,
  resizeImage,
  updateImage,
} from '../lib/canvas-model'
import { settleScene } from '../lib/scene/settle'
import type { Scene } from '../types'
import {
  cleanUp,
  drawnBox,
  elOf,
  frameItem,
  groupItem,
  lineItem,
  picture,
  pointer,
  scene,
  shapeItem,
  showScene,
  textItem,
  type Shown,
} from './canvas-fixture'

/*
 * Random gestures (drag one or two pictures, drag a frame, resize, move a
 * text, shape, line or group, resize or turn one of them), with the scene
 * changing under them (the
 * drawing, another tab) and ending in random ways. Texts, shapes, lines
 * and a group sit among the pictures. Two properties hold every time:
 *
 * - Released at any moment, everything stays where it was drawn just
 *   before; a picture dropped into a frame goes to its dashed box.
 * - However the gesture ends (release, a second finger, only looking,
 *   what it holds deleted, another project), what is drawn is the scene,
 *   and the scene is settled.
 */

/** Animation frames run when the test says (flush): fast and in order. */
const queued = new Map<number, FrameRequestCallback>()
let lastId = 0
function flush() {
  for (let k = 0; k < 10 && queued.size; k++) {
    const now = [...queued.values()]
    queued.clear()
    for (const cb of now) cb(performance.now())
  }
}

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    queued.set(++lastId, cb)
    return lastId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queued.delete(id))
})
afterEach(() => {
  cleanUp()
  queued.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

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

/** `mixed`: texts, shapes, lines and a group among the pictures. */
const start = (mixed = false) =>
  scene([
    frameItem('f1'),
    frameItem('f2', { y: 2000 }),
    picture('a', { frameId: 'f1' }),
    picture('b', { frameId: 'f1' }),
    picture('w', { frameId: 'f1', status: 'pending', img: undefined }),
    picture('c', { frameId: 'f2' }),
    picture('d', { frameId: 'f2' }),
    picture('u', { x: 3000, y: 0 }),
    picture('v', { x: 3000, y: 1000, status: 'pending', img: undefined }),
    ...(mixed
      ? [
          textItem('t', { x: -1500, y: 0 }),
          shapeItem('s', { x: -1500, y: 400 }),
          shapeItem('e', { x: -1500, y: 800, shape: 'ellipse', rotation: 30 }),
          lineItem('l', { x: -1500, y: 1200 }),
          groupItem('grp'),
          shapeItem('m1', { frameId: 'grp', x: -3000, y: 0 }),
          textItem('m2', { frameId: 'grp', x: -3000, y: 400 }),
        ]
      : []),
  ])

/** The texts, shapes and lines (group members too). */
const objects = (s: Scene) =>
  s.items.filter(
    (it) => it.kind === 'text' || it.kind === 'shape' || it.kind === 'line'
  )

type Box = { x: number; y: number; w: number; h: number }

const near = (a: Box | null, b: Box | null) =>
  !!a &&
  !!b &&
  Math.abs(a.x - b.x) < 0.01 &&
  Math.abs(a.y - b.y) < 0.01 &&
  Math.abs(a.w - b.w) < 0.01 &&
  Math.abs(a.h - b.h) < 0.01

const show = (b: Box | null) =>
  b &&
  `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}×${Math.round(b.h)}`

/** Every object where it is drawn. */
const drawn = (v: Shown) =>
  new Map(v.scene().items.map((it) => [it.id, drawnBox(v.cv, it.id)]))

/** The dashed boxes where held pictures will land (world = screen here). */
function ghosts(v: Shown): Box[] {
  return [...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-ghost')]
    .filter((g) => g.style.display !== 'none')
    .map((g) => {
      const m = /translate3d\(([-\d.e]+)px, ?([-\d.e]+)px/.exec(
        g.style.transform
      )
      return {
        x: Number(m?.[1]),
        y: Number(m?.[2]),
        w: Number.parseFloat(g.style.width),
        h: Number.parseFloat(g.style.height),
      }
    })
}

/** Everything drawn where the scene has it, and the scene settled. */
function agrees(v: Shown): string[] {
  const bad: string[] = []
  const s = v.scene()
  if (settleScene(s) !== s) bad.push('scene not settled')
  for (const it of s.items) {
    const d = drawnBox(v.cv, it.id)
    if (!near(d, it)) bad.push(`${it.id} drawn ${show(d)}, scene ${show(it)}`)
  }
  if (v.cv.el.querySelector('.is-drag')) bad.push('a picture still looks held')
  return bad
}

type End = 'release' | 'finger' | 'looking' | 'held-deleted' | 'project'
const ENDS: End[] = [
  'release',
  'release',
  'finger',
  'looking',
  'held-deleted',
  'project',
]

const finger = (id: number): PointerEventInit => ({
  pointerType: 'touch',
  pointerId: id,
})

/** The scene changing under the gesture: the drawing, or another tab. */
function change(
  s: Scene,
  pick: <T>(list: readonly T[]) => T,
  k: number
): Scene {
  const m = pick([
    'add-set',
    'append',
    'finish',
    'order',
    'size',
    'delete',
    'none',
  ] as const)
  if (m === 'add-set') {
    return addFrame(s, { id: `nf${k}`, title: 'new' }, [
      {
        id: `n${k}`,
        status: 'pending',
        natural: { w: 800, h: 800 },
        label: 'n',
        meta: {},
      },
    ])
  }
  if (m === 'append' && frames(s).length) {
    return appendImages(s, pick(frames(s)).id, [
      {
        id: `n${k}`,
        status: 'pending',
        natural: { w: 600, h: 900 },
        label: 'n',
        meta: {},
      },
    ])
  }
  if (m === 'finish') {
    const p = images(s).find((it) => it.status === 'pending')
    if (!p) return s
    // Drawn in another shape than planned.
    return updateImage(s, p.id, (it) => ({
      ...it,
      status: 'ready',
      natural: { w: 1200, h: 600 },
      img: { id: `img-${it.id}`, w: 1200, h: 600 },
    }))
  }
  if (m === 'order' && frames(s).length) {
    const f = pick(frames(s))
    return orderFrame(
      s,
      f.id,
      imagesIn(s, f.id)
        .map((it) => it.id)
        .reverse()
    )
  }
  if (m === 'size') return resizeImage(s, pick(images(s)).id, 500)
  // Any picture: one of two held ones, or the only one held, too.
  if (m === 'delete') return deleteImage(s, pick(images(s)).id)
  return s
}

/** One gesture: the log, and what went wrong (empty when nothing did). */
function step(
  v: Shown,
  r: () => number,
  k: number,
  mixed: boolean
): { log: string; bad: string[] } {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)]
  const { cv } = v
  const s = v.scene()
  const pics = images(s)
  const frs = frames(s)
  const kind = pick(
    mixed
      ? ([
          'drag',
          'drag',
          'two',
          'frame',
          'resize',
          'obj',
          'obj',
          'size',
          'rot',
        ] as const)
      : (['drag', 'drag', 'two', 'frame', 'resize'] as const)
  )
  const end = pick(ENDS)
  const to: [number, number] = [
    Math.round(r() * 3600) - 200,
    Math.round(r() * 3600) - 200,
  ]
  let held: string[] = []
  let log = ''
  // Touch everywhere, so that a second finger can end any of them; a
  // touch drags a picture that is already selected.
  if (kind === 'frame' && frs.length) {
    const f = pick(frs)
    const t = cv.el.querySelector(`[data-cv-title="${f.id}"]`)
    if (!t) return { log: 'no title', bad: [] }
    held = [f.id]
    log = `frame ${f.id}`
    pointer(t, 'pointerdown', f.x + 10, f.y - 20, finger(1))
  } else if (kind === 'resize' && pics.length) {
    const p = pick(pics)
    cv.select([p.id])
    const h = cv.el.querySelector('[data-cv-handle="se"]')
    if (!h) return { log: 'no handle', bad: [] }
    held = [p.id]
    to[0] = p.x + 100 + Math.round(r() * 1500)
    to[1] = p.y + 100 + Math.round(r() * 1500)
    log = `resize ${p.id}`
    pointer(h, 'pointerdown', p.x + p.w, p.y + p.h, finger(1))
  } else if (kind === 'size' && objects(s).length) {
    // A text, shape or line, or the group for one of its members.
    const o = pick(objects(s))
    const id = o.frameId === 'grp' && r() < 0.5 ? 'grp' : o.id
    const it = s.items.find((x) => x.id === id) ?? o
    cv.select([id])
    const h = cv.el.querySelector('[data-cv-handle="se"]')
    if (!h) return { log: 'no handle', bad: [] }
    held = [id]
    log = `size ${id}`
    pointer(h, 'pointerdown', it.x + it.w, it.y + it.h, finger(1))
  } else if (kind === 'rot' && objects(s).length) {
    const o = pick(objects(s))
    cv.select([o.id])
    const h = cv.el.querySelector('[data-cv-rotate]')
    if (!h) return { log: 'no handle', bad: [] }
    held = [o.id]
    log = `rot ${o.id}`
    pointer(h, 'pointerdown', o.x + o.w / 2, o.y - 30, finger(1))
  } else if (kind === 'obj' && objects(s).length) {
    const o = pick(objects(s))
    // A member is pressed for its group, which is selected.
    const target = o.frameId === 'grp' ? 'grp' : o.id
    if (r() < 0.3 && pics.length) {
      const p = pick(pics)
      held = [target, p.id]
    } else {
      held = [target]
    }
    cv.select(held)
    const el = elOf(cv, o.id)
    if (!el) return { log: 'no object', bad: [] }
    log = `obj ${held.join('+')}`
    pointer(el, 'pointerdown', o.x + 5, o.y + 2, finger(1))
  } else if (pics.length) {
    const p = pick(pics)
    const q = pick(pics)
    held = kind === 'two' && q !== p ? [p.id, q.id] : [p.id]
    cv.select(held)
    const el = elOf(cv, p.id)
    if (!el) return { log: 'no picture', bad: [] }
    log = `drag ${held.join('+')}`
    pointer(el, 'pointerdown', p.x + p.w / 2, p.y + p.h / 2, finger(1))
  } else {
    return { log: 'nothing', bad: [] }
  }
  log += ` to ${to}, ${end}`
  pointer(cv.el, 'pointermove', to[0] - 40, to[1] - 40, finger(1))
  if (r() < 0.5) flush()
  const next = change(v.scene(), pick, k)
  if (next !== v.scene()) {
    log += ', scene changed'
    v.set(next)
  }
  pointer(cv.el, 'pointermove', to[0], to[1], finger(1))
  if (end === 'release') {
    // Released at this moment: what is on screen now stays.
    flush()
    const before = drawn(v)
    const lifted = new Set(
      [...cv.el.querySelectorAll<HTMLElement>('.bd-cv-node.is-drag')].map(
        (el) => el.dataset.cvId ?? ''
      )
    )
    const slots = ghosts(v)
    pointer(cv.el, 'pointerup', to[0], to[1], finger(1))
    const bad: string[] = []
    for (const [id, was] of before) {
      const now = drawnBox(cv, id)
      const ok =
        lifted.has(id) && slots.length
          ? slots.some((g) => near(now, g))
          : near(now, was)
      if (!ok) bad.push(`${id} jumped on release: ${show(was)} -> ${show(now)}`)
    }
    return { log, bad: [...bad, ...agrees(v)] }
  }
  if (end === 'finger') {
    pointer(cv.el, 'pointerdown', 50, 50, finger(2))
    pointer(cv.el, 'pointerup', 50, 50, finger(2))
  } else if (end === 'looking') {
    cv.setReadOnly(true)
  } else if (end === 'held-deleted') {
    const gone = held.filter((id) =>
      images(v.scene()).some((it) => it.id === id)
    )
    if (gone.length && gone.length === held.length) {
      v.set(gone.reduce((acc, id) => deleteImage(acc, id), v.scene()))
    }
  } else {
    // Another project, which happens to look the same.
    cv.reset({ ...v.scene() }, { x: 0, y: 0, s: 1 })
  }
  pointer(cv.el, 'pointerup', to[0], to[1], finger(1))
  cv.setReadOnly(false)
  flush()
  return { log, bad: agrees(v) }
}

/** Runs `seeds` random runs; the runs that went wrong and how often each gesture came. */
function fuzz(seeds: number, mixed: boolean) {
  const failed: string[] = []
  const counts = new Map<string, number>()
  for (let seed = 1; seed <= seeds; seed++) {
    const r = rng(seed)
    const v = showScene(start(mixed))
    const log: string[] = []
    for (let k = 1; k <= 6 && images(v.scene()).length; k++) {
      const out = step(v, r, k, mixed)
      log.push(out.log)
      const kind = out.log.split(' ')[0]
      counts.set(kind, (counts.get(kind) ?? 0) + 1)
      if (out.bad.length) {
        failed.push(
          `seed ${seed}: ${log.slice(-3).join(' | ')} => ${out.bad[0]}`
        )
        break
      }
    }
    cleanUp()
  }
  return {
    wrong: `${failed.length} of ${seeds} runs wrong\n${failed.slice(0, 6).join('\n')}`,
    counts,
  }
}

// Hundreds of canvases are built: a busy machine (the whole suite) needs
// more than the default 20 s.
const LONG = 60_000

test(
  'released at any moment or ended any other way, the canvas shows what is saved',
  () => {
    const { wrong, counts } = fuzz(300, false)
    expect(wrong).toBe('0 of 300 runs wrong\n')
    // Every kind of gesture was tried.
    for (const kind of ['drag', 'frame', 'resize']) {
      expect(counts.get(kind) ?? 0).toBeGreaterThan(100)
    }
  },
  LONG
)

test(
  'with texts, shapes, lines and a group among the pictures, the same holds',
  () => {
    const { wrong, counts } = fuzz(150, true)
    expect(wrong).toBe('0 of 150 runs wrong\n')
    for (const kind of ['drag', 'frame', 'resize', 'obj']) {
      expect(counts.get(kind) ?? 0).toBeGreaterThan(60)
    }
    for (const kind of ['size', 'rot']) {
      expect(counts.get(kind) ?? 0).toBeGreaterThan(40)
    }
  },
  LONG
)

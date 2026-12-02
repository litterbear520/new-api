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
/*
 * Where the canvas of the live build (my-ui 72455792c) put frames and
 * pictures: its setState, addGroup without a place and updateImage with a
 * new picture size, as lib/canvas/state.ts, groups.ts and nodes.ts did
 * them, without the DOM. The canvas now shows the scene as it is, so tests
 * use this to check that scenes put everything where the live build did.
 */

type Point = { x: number; y: number }
type Rect = { x: number; y: number; w: number; h: number }

/** What the live canvas's setState took. */
export type LiveInput = {
  groups?: Array<{
    id: string
    title?: string
    subtitle?: string
    x?: number | null
    y?: number | null
    children?: string[]
  }>
  images?: Array<{
    id: string
    groupId?: string | null
    w?: unknown
    h?: unknown
    dw?: unknown
    x?: number | null
    y?: number | null
  }>
}

type Spec = NonNullable<LiveInput['images']>[number]

export type LiveFrame = {
  type: 'group'
  id: string
  title: string
  x: number
  y: number
  w: number
  h: number
  children: string[]
}

export type LivePicture = {
  type: 'image'
  id: string
  groupId: string | null
  w: number
  h: number
  /** Where and how big it showed. */
  x: number
  y: number
  dw: number
  dh: number
  userSized: boolean
}

const LAY = {
  pad: 40,
  gap: 32,
  rowGap: 40,
  maxRowW: 5400,
  maxPerRow: 5,
  emptyW: 640,
  emptyH: 360,
  groupGap: 320,
  maxDisplayW: 1200,
}

function flow(items: Array<{ w: number; h: number }>) {
  const pos: Point[] = []
  let x = LAY.pad
  let y = LAY.pad
  let rowH = 0
  let count = 0
  let maxX = 0
  for (const it of items) {
    const full = x + it.w > LAY.maxRowW - LAY.pad || count >= LAY.maxPerRow
    if (count > 0 && full) {
      x = LAY.pad
      y += rowH + LAY.rowGap
      rowH = 0
      count = 0
    }
    pos.push({ x, y })
    x += it.w + LAY.gap
    rowH = Math.max(rowH, it.h)
    count++
    maxX = Math.max(maxX, x - LAY.gap)
  }
  if (!items.length) return { pos, w: LAY.emptyW, h: LAY.emptyH }
  return { pos, w: maxX + LAY.pad, h: y + rowH + LAY.pad }
}

function dispSize(w: number, h: number, dw?: unknown): [number, number] {
  const d = (dw as number) || Math.min(w, LAY.maxDisplayW)
  return [d, (d * h) / w]
}

function union(a: Rect | null, b: Rect): Rect {
  if (!a) return b
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  }
}

/** A live canvas holding what `input` gave it, as setState left it. */
export function liveCanvas(input: LiveInput) {
  const groups = new Map<string, LiveFrame>()
  const nodes = new Map<string, LivePicture>()
  const gOrder: string[] = []

  function contentBounds(): Rect | null {
    let r: Rect | null = null
    for (const g of groups.values()) r = union(r, g)
    for (const n of nodes.values()) {
      if (n.groupId) continue
      r = union(r, { x: n.x, y: n.y, w: n.dw, h: n.dh })
    }
    return r
  }

  function layoutGroup(g: LiveFrame) {
    const list = g.children.flatMap((id) => nodes.get(id) ?? [])
    const r = flow(list.map((n) => ({ w: n.dw, h: n.dh })))
    g.w = r.w
    g.h = r.h
    list.forEach((n, i) => {
      n.x = g.x + r.pos[i].x
      n.y = g.y + r.pos[i].y
    })
  }

  function addGroup(spec: {
    id: string
    title?: string
    x?: number | null
    y?: number | null
  }): LiveFrame {
    const id = String(spec.id)
    const have = groups.get(id)
    if (have) {
      if (spec.title != null) have.title = spec.title
      if (spec.x != null && spec.y != null) {
        have.x = Number(spec.x)
        have.y = Number(spec.y)
        layoutGroup(have)
      }
      return have
    }
    const g: LiveFrame = {
      type: 'group',
      id,
      title: spec.title || '',
      x: 0,
      y: 0,
      w: LAY.emptyW,
      h: LAY.emptyH,
      children: [],
    }
    if (spec.x != null && spec.y != null) {
      g.x = Number(spec.x)
      g.y = Number(spec.y)
    } else {
      const b = contentBounds()
      const first = groups.get(gOrder[0] ?? '')
      if (b) {
        g.x = first ? first.x : b.x
        g.y = b.y + b.h + LAY.groupGap
      }
    }
    groups.set(id, g)
    gOrder.push(id)
    layoutGroup(g)
    return g
  }

  function addImage(spec: Spec) {
    const id = String(spec.id)
    if (nodes.has(id)) return
    const w = Math.max(1, Number(spec.w) || 1024)
    const h = Math.max(1, Number(spec.h) || 1024)
    const [dw, dh] = dispSize(w, h, spec.dw)
    const n: LivePicture = {
      type: 'image',
      id,
      groupId: null,
      w,
      h,
      x: 0,
      y: 0,
      dw,
      dh,
      userSized: !!spec.dw,
    }
    const g = spec.groupId != null ? groups.get(String(spec.groupId)) : null
    if (g) {
      n.groupId = g.id
      g.children.push(id)
    } else if (spec.x != null && spec.y != null) {
      n.x = Number(spec.x)
      n.y = Number(spec.y)
    } else {
      const b = contentBounds()
      if (b) {
        n.x = b.x
        n.y = b.y + b.h + LAY.groupGap
      }
    }
    nodes.set(id, n)
    if (g) layoutGroup(g)
  }

  // setState: each frame is filled before the next one is placed below it.
  const byId = new Map<string, Spec>()
  for (const n of input.images ?? []) byId.set(String(n.id), n)
  for (const g of input.groups ?? []) {
    addGroup(g)
    for (const cid of g.children ?? []) {
      const n = byId.get(String(cid))
      if (!n) continue
      addImage({ ...n, groupId: g.id })
      byId.delete(String(cid))
    }
  }
  for (const n of byId.values()) {
    const inGroup = n.groupId != null && groups.has(String(n.groupId))
    addImage({ ...n, groupId: inGroup ? n.groupId : null })
  }

  return {
    /** Frames in their order, then pictures in the order they came. */
    frames: () => gOrder.flatMap((id) => groups.get(id) ?? []),
    pictures: () => [...nodes.values()],
    getNode: (id: string): LivePicture | LiveFrame | null =>
      nodes.get(id) ?? groups.get(id) ?? null,
    /** A new set without a place: below everything. */
    addGroup: (id: string) => ({ ...addGroup({ id }) }),
    /** The drawing wrote the picture's size. */
    resized: (id: string, w: number, h: number) => {
      const n = nodes.get(id)
      if (!n) return null
      n.w = w || n.w
      n.h = h || n.h
      ;[n.dw, n.dh] = dispSize(n.w, n.h, n.userSized ? n.dw : null)
      const g = n.groupId ? groups.get(n.groupId) : undefined
      if (g) layoutGroup(g)
      return { ...n }
    },
  }
}

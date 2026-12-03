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
import { deflateSync } from 'node:zlib'

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useSearch,
} from '@tanstack/react-router'
import { render } from '@testing-library/react'
import { createElement } from 'react'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { AssetsView } from '../components/assets/assets-view'
import { takeIn } from '../lib/assets/files'
import { createKit, newKit, saveKit } from '../lib/assets/kits'
import type { Kit, KitKind } from '../lib/assets/types'
import type { Project } from '../types'

/*
 * 我的素材 as a page for tests: the /draw route with its search, the
 * user's kits made through the library's own code, and pictures with
 * bytes no text decoder reads (REVIEW 3).
 */

function Page() {
  const search = useSearch({ strict: false }) as { tab?: string; kit?: string }
  return createElement(AssetsView, { tab: search.tab, kitId: search.kit })
}

/** 我的素材 at `url` for user `uid`, with `projects` open in this tab. */
export function renderAssets(
  url: string,
  uid: number,
  projects: Project[] = []
) {
  useBearDrawStore.setState({ uid, projects, brandKit: null })
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: Page,
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  render(createElement(RouterProvider, { router }))
  return router
}

/** A stored kit of `kind` named `name`, holding `files` in its first group. */
export async function storedKit(
  uid: number,
  kind: KitKind,
  name: string,
  files: string[] = []
): Promise<Kit> {
  const kit = newKit(
    kind,
    `k-${name}-${Math.random().toString(36).slice(2)}`,
    1
  )
  await createKit(uid, kit)
  const [first, ...rest] = kit.groups
  const saved = await saveKit(
    uid,
    { ...kit, name, groups: [{ ...first, files }, ...rest] },
    1
  )
  if (!saved.ok) throw new Error(saved.why)
  return saved.kit
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(
    [...type].map((c) => c.charCodeAt(0)),
    4
  )
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/** A real PNG of random pixels: its bytes are not UTF-8 (REVIEW 3). */
export function randomPng(name: string, w = 16, h = 16): File {
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, w)
  view.setUint32(4, h)
  header.set([8, 2, 0, 0, 0], 8)
  const rows = new Uint8Array((w * 3 + 1) * h)
  crypto.getRandomValues(rows)
  for (let y = 0; y < h; y++) rows[y * (w * 3 + 1)] = 0
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', new Uint8Array(deflateSync(rows))),
    chunk('IEND', new Uint8Array()),
  ]
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    bytes.set(p, at)
    at += p.length
  }
  let utf8 = true
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    utf8 = false
  }
  if (utf8) throw new Error('the pixels happened to be UTF-8; run again')
  return new File([bytes], name, { type: 'image/png' })
}

/** A picture uploaded into the library through the library's own code. */
export async function libraryFile(uid: number, name: string) {
  const { file } = await takeIn(uid, {
    origin: 'upload',
    blob: randomPng(name),
    name,
  })
  return file
}

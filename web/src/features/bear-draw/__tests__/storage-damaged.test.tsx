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
import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import ObjectBar from '../components/canvas/canvas-object-bar'
import CanvasPanel from '../components/canvas/canvas-panels'
import { loadProjectRecord } from '../lib/storage'
import type { Scene } from '../types'
import { cleanUp, nextFrame, showScene } from './canvas-fixture'
import { fakeIndexedDb, type Row } from './fake-indexed-db'

/*
 * Objects stored with fields missing or of the wrong type (another build,
 * or damage): reading fixes each field the page reads, so the canvas, 图层
 * and the selection bar show them without an error.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
const rows = new Map<string, Row>()
vi.stubGlobal('indexedDB', fakeIndexedDb(rows))

beforeEach(() => {
  rows.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  document.body.replaceChildren()
})

const record = (items: unknown[]): Row => ({
  id: 'p',
  uid: 1,
  rev: 1,
  title: 't',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  camera: null,
  scene: { v: 2, background: null, items },
})

async function read(item: unknown): Promise<Scene> {
  rows.set('p', record([item]))
  const r = await loadProjectRecord('p')
  if (!r) throw new Error('not read')
  return r.project.scene
}

const box = { x: 0, y: 0, w: 200, h: 100 }
const damaged: Array<
  [string, Record<string, unknown>, Record<string, unknown>]
> = [
  [
    'a text without its words',
    { kind: 'text', ...box, size: 32, color: '#222' },
    { text: '' },
  ],
  [
    'a text whose words are a number',
    { kind: 'text', ...box, text: 5, size: 32, color: '#222' },
    { text: '' },
  ],
  [
    'a text with only a box',
    { kind: 'text', ...box },
    { text: '', size: 32, color: '#222222' },
  ],
  ['a shape with only a box', { kind: 'shape', ...box }, { color: '#e2e1de' }],
  ['a line with only a box', { kind: 'line', ...box }, { color: '#393939' }],
  [
    'a shape whose name is an object',
    { kind: 'shape', ...box, color: '#eee', label: { a: 1 } },
    { label: undefined },
  ],
  [
    'a frame whose subtitle is a number',
    { kind: 'frame', ...box, layoutMode: 'auto', title: 'x', subtitle: 3 },
    { subtitle: undefined },
  ],
  [
    'a frame whose title is a number',
    { kind: 'frame', ...box, title: 3 },
    { title: undefined },
  ],
  [
    'a frame with an unknown layout',
    { kind: 'frame', ...box, layoutMode: 'grid' },
    { layoutMode: undefined },
  ],
  [
    'a group that holds itself',
    { kind: 'group', ...box, frameId: 'o' },
    { frameId: undefined },
  ],
  [
    'a picture with strings for crop and turn',
    { kind: 'image', ...box, crop: 'x', rotation: 'y' },
    { crop: undefined, rotation: undefined, label: '' },
  ],
  [
    'a shape locked with a string',
    { kind: 'shape', ...box, color: '#eee', locked: 'yes' },
    { locked: undefined },
  ],
]

describe('a stored object with a damaged field', () => {
  test.each(damaged)('%s: the field is fixed', async (_name, item, fixed) => {
    const s = await read({ id: 'o', ...item })
    expect(s.items).toHaveLength(1)
    const got = s.items[0] as unknown as Record<string, unknown>
    for (const [k, v] of Object.entries(fixed)) expect(got[k], k).toEqual(v)
  })

  test.each(damaged)(
    '%s: shown on the canvas, in 图层 and on the selection bar',
    async (_name, item) => {
      const s = await read({ id: 'o', ...item })
      const v = showScene(s)
      v.cv.select(['o'])
      await nextFrame()
      v.cv.el.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      )
      cleanUp()
      render(
        <CanvasPanel
          open={{ kind: 'layers', anchor: { x: 20, y: 500 } }}
          scene={s}
          selection={[]}
          onCommit={() => {}}
          onSelect={() => {}}
          onClose={() => {}}
        />
      ).unmount()
      const slot = document.createElement('div')
      document.body.append(slot)
      render(
        <ObjectBar scene={s} id='o' slot={slot} onCommit={() => {}} />
      ).unmount()
    }
  )

  test('a text without a box is dropped: nothing would show it', async () => {
    expect((await read({ id: 'o', kind: 'text', text: 'hi' })).items).toEqual(
      []
    )
  })

  test('a clean object comes back as stored', async () => {
    const it = { id: 'o', kind: 'shape', ...box, color: '#eee', label: 'A' }
    expect((await read(it)).items).toEqual([it])
  })
})

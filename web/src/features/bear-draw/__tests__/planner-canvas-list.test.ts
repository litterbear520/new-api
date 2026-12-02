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
import { describe, expect, test, vi } from 'vitest'

import { matchCanvas } from '../components/composer/trigger'
import { buildSystemPrompt } from '../lib/agent/prompt'
import { loadProjectRecord } from '../lib/storage'
import type { CanvasGroup, CanvasNode, Project } from '../types'
import { fakeIndexedDb, type Row } from './fake-indexed-db'

/*
 * The planner's list of the pictures on the canvas, and the 「@」 picker,
 * for a project stored before the scene: the same lines in the same order
 * as before, which was the order the pictures were made in.
 */

const rows = new Map<string, Row>()
vi.stubGlobal('indexedDB', fakeIndexedDb(rows))

/** The canvas lines of lib/agent/prompt.ts before the scene, word for word. */
function oldCanvasLines(p: { groups: CanvasGroup[]; nodes: CanvasNode[] }) {
  const ready = p.nodes.filter((n) => n.status === 'ready' && n.img)
  if (!ready.length) return '## 画布\n画布上还没有图。'
  const groups = new Map(p.groups.map((g) => [g.id, g.title]))
  const lines = ready.slice(-40).map((n) => {
    const where = n.groupId ? groups.get(n.groupId) : null
    const kind = n.meta.upload ? '用户上传' : '已画好'
    const clear = n.img?.clear ? ' 透明底' : ''
    return `- ${n.id}「${n.label}」${where ? `（${where}）` : ''} ${n.img?.w}×${n.img?.h} ${kind}${clear}`
  })
  return `## 画布上的图（改图时用 id 作为 base）\n${lines.join('\n')}`
}

const node = (
  id: string,
  groupId: string,
  over: Partial<CanvasNode> = {}
): CanvasNode => ({
  id,
  groupId,
  status: 'ready',
  img: { id: `img-${id}`, w: 800, h: 800 },
  w: 800,
  h: 800,
  label: id,
  meta: {},
  ...over,
})
const upload = (id: string) => node(id, 'up', { meta: { upload: true } })

/** One upload, `n` pictures drawn in sets of four, then a second upload. */
function oldRecord(n: number) {
  const drawn = Array.from({ length: n }, (_, i) =>
    node(`n${i}`, `g${Math.floor(i / 4)}`)
  )
  const nodes = [upload('u1'), ...drawn, upload('u2')]
  const sets = [...new Set(drawn.map((d) => d.groupId as string))].map(
    (id) => ({
      id,
      title: id,
      children: drawn.filter((d) => d.groupId === id).map((d) => d.id),
    })
  )
  const groups: CanvasGroup[] = [
    { id: 'up', title: '你的图片', children: ['u1', 'u2'] },
    ...sets,
  ]
  return {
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
    groups,
    nodes,
  }
}

async function opened(row: ReturnType<typeof oldRecord>): Promise<Project> {
  rows.set('p', row)
  const record = await loadProjectRecord('p')
  if (!record) throw new Error('not stored')
  return record.project
}

const canvasPart = (prompt: string) => prompt.slice(prompt.indexOf('## 画布'))
const ids = (text: string) =>
  [...text.matchAll(/^- (\S+?)「/gm)].map((m) => m[1])

describe('pictures of a project stored before the scene', () => {
  test('the planner sees the same lines in the same order', async () => {
    const row = oldRecord(4)
    const project = await opened(row)
    const now = canvasPart(
      buildSystemPrompt({ skills: [], project, brand: null })
    )
    expect(now).toBe(oldCanvasLines(row))
    expect(ids(now)).toEqual(['u1', 'n0', 'n1', 'n2', 'n3', 'u2'])
  })

  test('with more than 40, the latest upload is still among the last 40', async () => {
    const row = oldRecord(44)
    const project = await opened(row)
    const now = canvasPart(
      buildSystemPrompt({ skills: [], project, brand: null })
    )
    expect(now).toBe(oldCanvasLines(row))
    expect(ids(now).at(-1)).toBe('u2')
  })

  test('「@」 lists them in the order they were made', async () => {
    const row = oldRecord(4)
    const project = await opened(row)
    expect(
      matchCanvas(project, '', (n) => `图${n}`).map((p) => p.node.id)
    ).toEqual(row.nodes.map((n) => n.id))
  })
})

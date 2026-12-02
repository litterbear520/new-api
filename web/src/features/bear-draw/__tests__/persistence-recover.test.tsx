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
import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { saveState, useBearDrawPersistence } from '../hooks/use-persistence'
import { loadProjectRecords } from '../lib/storage'
import type { Project } from '../types'
import { scene } from './canvas-fixture'

/*
 * Storage that failed once (a private window, a broken database) and works
 * on the next load, without a reload of the page: saving is back on.
 */

vi.mock('sonner', () => ({ toast: { warning: vi.fn() } }))
vi.mock('../lib/storage', async (original) => ({
  ...(await original<typeof import('../lib/storage')>()),
  loadProjectRecords: vi.fn(async () => []),
  saveProject: vi.fn(async () => ({ ok: true, rev: 1 })),
}))
vi.mock('@/features/draw/lib/storage', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/storage')>()),
  loadRooms: vi.fn(async () => []),
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))

const project = (id: string): Project => ({
  id,
  title: id,
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [
    { id: `${id}-m`, role: 'user', at: 1, mode: 'agent', text: 'hi', refs: [] },
  ],
  transcript: [],
  scene: scene([]),
})

const leave = () => {
  const e = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(e)
  return e
}

test('a load that works after one that failed turns saving back on', async () => {
  vi.mocked(loadProjectRecords).mockRejectedValueOnce(new Error('no database'))
  const first = renderHook(() => useBearDrawPersistence(1))
  await waitFor(() => expect(first.result.current).toBe('unavailable'))
  act(() => useBearDrawStore.getState().putProject(project('a')))
  expect(saveState('a')).toBe('off')
  first.unmount()

  // Another account signs in on the same page: its projects load.
  const second = renderHook(() => useBearDrawPersistence(2))
  await waitFor(() => expect(second.result.current).toBe('ready'))
  act(() => useBearDrawStore.getState().putProject(project('b')))
  expect(saveState('b')).toBe('saving')
  expect(leave().defaultPrevented).toBe(true)
  await waitFor(() => expect(saveState('b')).toBe('saved'))
})

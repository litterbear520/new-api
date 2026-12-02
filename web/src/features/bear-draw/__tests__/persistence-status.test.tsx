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
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { CanvasPane } from '../components/project/canvas-pane'
import {
  saveNow,
  useBearDrawPersistence,
  saveState,
} from '../hooks/use-persistence'
import { loadProjectRecords, saveProject } from '../lib/storage'
import type { Project } from '../types'
import { scene } from './canvas-fixture'

/*
 * What the canvas says about saving (C-66 to C-68), read from the saves
 * themselves: 保存中… while a change waits or is written, 已保存, or the
 * failure with 重试保存, and no more canvas edits until it saves. ⌘S
 * writes at once. Closing the page with a change not stored asks first.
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

const project = (id: string, title = id): Project =>
  ({
    id,
    title,
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [{ id: `${id}-m`, role: 'user', text: 'hi', refs: [], at: 1 }],
    transcript: [],
    scene: scene([]),
  }) as unknown as Project

const full = () => new DOMException('full', 'QuotaExceededError')

async function ready() {
  vi.mocked(loadProjectRecords).mockResolvedValue([])
  const { result } = renderHook(() => useBearDrawPersistence(1))
  await waitFor(() => expect(result.current).toBe('ready'))
}

/** The save state as the pane reads it, now. */
const stateOf = (id: string) => ({
  result: {
    get current() {
      return saveState(id)
    },
  },
})

function leave(): Event {
  const e = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(e)
  return e
}

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('the save state', () => {
  test('saving while a change waits, saved once written; closing asks only meanwhile', async () => {
    await ready()
    vi.useFakeTimers()
    vi.mocked(saveProject).mockResolvedValue({ ok: true, rev: 1 })
    const state = stateOf('a')
    act(() => useBearDrawStore.getState().putProject(project('a')))
    expect(state.result.current).toBe('saving')
    expect(leave().defaultPrevented).toBe(true)
    await act(() => vi.advanceTimersByTimeAsync(600))
    expect(state.result.current).toBe('saved')
    expect(leave().defaultPrevented).toBe(false)
  })

  test('⌘S writes at once instead of after the pause', async () => {
    await ready()
    vi.useFakeTimers()
    vi.mocked(saveProject).mockClear()
    act(() => useBearDrawStore.getState().putProject(project('b')))
    await act(async () => saveNow('b'))
    expect(saveProject).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(600))
    expect(saveProject).toHaveBeenCalledTimes(1)
  })

  test('a failed save stays failed until 重试保存 stores it', async () => {
    await ready()
    vi.useFakeTimers()
    vi.mocked(saveProject).mockRejectedValue(full())
    const state = stateOf('c')
    act(() => useBearDrawStore.getState().putProject(project('c')))
    await act(() => vi.advanceTimersByTimeAsync(600))
    expect(state.result.current).toBe('failed')
    expect(leave().defaultPrevented).toBe(true)
    vi.mocked(saveProject).mockResolvedValue({ ok: true, rev: 1 })
    await act(async () => saveNow('c'))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(state.result.current).toBe('saved')
  })
})

describe('on the canvas pane', () => {
  const pane = (p: Project) => (
    <CanvasPane
      project={p}
      dark={false}
      hidden={false}
      readOnly={false}
      chatHidden={false}
      canvasRef={() => {}}
      onShowChat={vi.fn()}
      onEdit={vi.fn()}
      onMarked={vi.fn()}
      onUpload={vi.fn()}
      onExport={vi.fn()}
      onChat={vi.fn()}
    />
  )

  test('the state shows in the bar; failed, the canvas takes no edits until 重试保存 works', async () => {
    await ready()
    vi.useFakeTimers()
    vi.mocked(saveProject).mockRejectedValue(full())
    act(() => useBearDrawStore.getState().putProject(project('d')))
    const view = render(pane(project('d')))
    const said = () => view.container.querySelector('.bd-cvp-save')?.textContent
    expect(said()).toBe('Saving…')
    await act(() => vi.advanceTimersByTimeAsync(600))
    expect(said()).toBe('Save failed')
    const tool =
      view.container.querySelector<HTMLButtonElement>('[data-tool="rect"]')
    expect(tool?.hidden).toBe(true)
    vi.mocked(saveProject).mockResolvedValue({ ok: true, rev: 1 })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry saving' }))
    })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(said()).toBe('Saved')
    expect(tool?.hidden).toBe(false)
    view.unmount()
  })

  test('an empty canvas says where to start', async () => {
    await ready()
    render(pane(project('e')))
    expect(
      screen.getByText('Type your idea to start creating, or press C to chat')
    ).toBeTruthy()
  })
})

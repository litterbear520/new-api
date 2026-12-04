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
import { render, screen, waitFor } from '@testing-library/react'
import { t } from 'i18next'
import { useEffect, useRef } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  type Arrival,
  findProject,
  useBearDrawStore,
} from '@/stores/bear-draw-store'

import { canvasHandle } from '../components/canvas/canvas-handle'
import { Composer, type ComposerHandle } from '../components/composer/composer'
import { useArrival } from '../components/project/use-arrival'
import { useCanvasFocus } from '../components/project/use-canvas-focus'
import { useProjectActions } from '../components/project/use-project-actions'
import { DEFAULT_PREFS } from '../constants'
import type { CanvasApi } from '../lib/canvas/types'
import { toolPrompts } from '../lib/tool-words'
import type { Project } from '../types'
import { cleanUp, elOf, picture, scene, showScene } from './canvas-fixture'

/*
 * A home tool's project when it opens (H-30, H-31): a tool that fills the
 * chat's box puts the picture and its sentence there and leaves the canvas
 * closed; another tool opens the canvas with its session on the picture.
 * Either happens once: the project opened again opens nothing.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('../lib/engine', () => ({
  storeAttachments: vi.fn(async () => []),
  estimatePicture: vi.fn(() => 0.03),
  isBusy: vi.fn(() => false),
}))
vi.mock('../hooks/use-env', () => {
  const env = {
    uid: 1,
    imageModels: [],
    brainModels: [],
    prices: new Map(),
    groupRatio: 1,
    balanceUsd: 10,
    loading: false,
    failed: false,
  }
  return { useBearDrawEnv: () => env }
})
vi.mock('@/features/draw/hooks/use-image-url', () => ({
  useImageUrl: () => undefined,
}))

const shot = () => scene([picture('n1', { label: '图1' })])

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  const p: Project = {
    id: 'p1',
    title: 'Crop',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: shot(),
  }
  useBearDrawStore.setState({
    prefs: { ...DEFAULT_PREFS },
    brandKit: null,
    mySkills: [],
    live: {},
    projects: [p],
    arrival: null,
  })
})
afterEach(() => cleanUp())

const arrive = (tool: Arrival['tool']) =>
  useBearDrawStore
    .getState()
    .setArrival({ projectId: 'p1', nodeId: 'n1', tool })

const layout = () => findProject('p1')?.layout

/**
 * The project page's parts this needs: its box, its actions, the canvas
 * focus, and the canvas, which (as on the page) is there only once opened.
 */
function Page(props: { canvas?: () => CanvasApi | null }) {
  const composerRef = useRef<ComposerHandle | null>(null)
  const canvas = useCanvasFocus()
  const act = useProjectActions({
    projectId: 'p1',
    narrow: false,
    composerRef,
    focusCanvas: canvas.request,
    canvasOpening: canvas.opening,
    compareOnCanvas: canvas.compare,
    setSheet: vi.fn(),
    balanceUsd: 10,
    busy: false,
    goHome: vi.fn(),
  })
  useArrival('p1', true, {
    onEdit: act.onEdit,
    openCanvas: act.openCanvas,
    openTool: canvas.openTool,
  })
  const open = useBearDrawStore(
    (s) => (s.projects.find((p) => p.id === 'p1')?.layout ?? 'chat') !== 'chat'
  )
  const { setHandle } = canvas
  const cv = props.canvas
  useEffect(() => {
    if (open && cv) setHandle(canvasHandle(cv))
  }, [open, cv, setHandle])
  return (
    <Composer
      ref={composerRef}
      variant='dock'
      projectId='p1'
      onSend={vi.fn()}
    />
  )
}

const box = () =>
  screen.getByRole('textbox', {
    name: 'Describe what you want to design',
  }) as HTMLTextAreaElement

describe('a home tool’s project when it opens', () => {
  test('去背景: the picture and its sentence in the box, the canvas closed', async () => {
    arrive('removeBg')
    render(<Page />)
    await waitFor(() => expect(box().value).toBe(toolPrompts(t).removeBg))
    expect(screen.getByText('@图1')).toBeTruthy()
    expect(layout()).toBeUndefined()
    expect(useBearDrawStore.getState().arrival).toBeNull()
  })

  test('opened again, nothing opens a second time', async () => {
    arrive('removeBg')
    const first = render(<Page />)
    await waitFor(() => expect(box().value).not.toBe(''))
    first.unmount()
    // the box's draft is this tab's: gone, as after closing it
    sessionStorage.clear()
    render(<Page />)
    await new Promise((r) => setTimeout(r, 50))
    expect(box().value).toBe('')
    expect(screen.queryByText('@图1')).toBeNull()
  })

  test('裁剪: the canvas opens with the crop on the picture', async () => {
    const v = showScene(shot(), { camera: { x: 0, y: 0, s: 0.5 } })
    arrive('crop')
    render(<Page canvas={() => v.cv} />)
    await waitFor(() => expect(layout()).toBe('split'))
    await waitFor(() =>
      expect(elOf(v.cv, 'n1')?.querySelectorAll('.bd-cv-crop')).toHaveLength(1)
    )
    expect(v.cv.getSelection()).toEqual(['n1'])
    expect(box().value).toBe('')
    expect(useBearDrawStore.getState().arrival).toBeNull()
  })
})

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
import { act, render, renderHook, screen } from '@testing-library/react'
import { createRef } from 'react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { Composer, type ComposerHandle } from '../components/composer/composer'
import { useProjectActions } from '../components/project/use-project-actions'
import { DEFAULT_PREFS, MAX_REFS } from '../constants'
import type { Project } from '../types'
import { picture, scene } from './canvas-fixture'

/*
 * The seven tools that fill the chat's box (I): on a picture the box
 * already holds, 接着改 counts as done and the sentence goes in even when
 * the box holds as many pictures as it can; only a picture that truly
 * does not fit leaves the sentence out, and a toast says why.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))

vi.mock('../lib/engine', () => ({
  storeAttachments: vi.fn(async () => []),
  estimatePicture: vi.fn(() => 0.03),
  isBusy: vi.fn(() => false),
  runUserMessage: vi.fn(),
  stopRun: vi.fn(),
  answerQuestion: vi.fn(),
  choosePlan: vi.fn(),
  editPlan: vi.fn(),
  redrawFromPlan: vi.fn(),
  retryStep: vi.fn(),
  retryPicture: vi.fn(),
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

const SENTENCE = '把这张图变清晰，构图、文字和主体保持不变。'

beforeEach(() => {
  vi.mocked(toast).mockClear()
  const p: Project = {
    id: 'p1',
    title: 'p1',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: scene(
      Array.from({ length: MAX_REFS + 1 }, (_, i) =>
        picture(`n${i + 1}`, {
          img: { id: `i${i + 1}`, w: 100, h: 100 },
          label: `图${i + 1}`,
        })
      )
    ),
  }
  useBearDrawStore.setState({
    prefs: { ...DEFAULT_PREFS },
    brandKit: null,
    mySkills: [],
    live: {},
    projects: [p],
  })
})

/** The composer holding pictures i1 … i4, and the page's actions. */
function full() {
  const composerRef = createRef<ComposerHandle>()
  render(<Composer ref={composerRef} variant='dock' onSend={vi.fn()} />)
  const box = screen.getByRole('textbox', {
    name: 'Describe what you want to design',
  }) as HTMLTextAreaElement
  act(() => {
    composerRef.current?.addRefs(
      Array.from({ length: MAX_REFS }, (_, i) => ({
        id: `i${i + 1}`,
        w: 100,
        h: 100,
        label: `图${i + 1}`,
      }))
    )
  })
  const { result } = renderHook(() =>
    useProjectActions({
      projectId: 'p1',
      narrow: false,
      composerRef,
      focusCanvas: vi.fn(),
      canvasOpening: vi.fn(),
      compareOnCanvas: vi.fn(),
      setSheet: vi.fn(),
      balanceUsd: 10,
      busy: false,
      goHome: vi.fn(),
    })
  )
  return { box, actions: result }
}

describe('a picture tool’s sentence when the box is full (I)', () => {
  test('the picture is one of those in the box: the sentence goes in, nothing is said', () => {
    const { box, actions } = full()
    act(() => actions.current.onEdit(['n1'], SENTENCE))
    expect(box.value).toBe(SENTENCE)
    expect(toast).not.toHaveBeenCalled()
  })

  test('another picture, with no room for it: no sentence, and a toast says how many fit', () => {
    const { box, actions } = full()
    act(() => actions.current.onEdit([`n${MAX_REFS + 1}`], SENTENCE))
    expect(box.value).toBe('')
    expect(toast).toHaveBeenCalledWith(`Up to ${MAX_REFS} pictures per message`)
  })
})

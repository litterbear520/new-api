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
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import type { ComposerHandle } from '../components/composer/composer'
import { useProjectActions } from '../components/project/use-project-actions'
import { sceneFromLegacy } from '../lib/scene/migrate'
import type { Project, ProjectLayout } from '../types'

function project(layout?: ProjectLayout): Project {
  return {
    id: 'p1',
    title: 'Set',
    createdAt: 1,
    updatedAt: 100,
    cost: 0,
    messages: [],
    transcript: [],
    scene: sceneFromLegacy(
      [{ id: 'g1', title: '主图', x: 0, y: 0, children: ['n1'] }],
      [
        {
          id: 'n1',
          groupId: 'g1',
          status: 'ready',
          w: 1024,
          h: 1024,
          label: '首图',
          meta: {},
          img: { id: 'i1', w: 1024, h: 1024 },
        },
      ]
    ),
    layout,
  }
}

/** The project page's actions on a wide or narrow card. */
function actions(narrow: boolean, layout?: ProjectLayout) {
  useBearDrawStore.setState({ projects: [project(layout)] })
  const composer: ComposerHandle = {
    focus: vi.fn(),
    setText: vi.fn(),
    appendText: vi.fn(),
    setSkill: vi.fn(),
    applyPreset: vi.fn(),
    addRefs: vi.fn(),
    addFiles: vi.fn(),
  }
  const setSheet = vi.fn()
  const focusCanvas = vi.fn()
  const { result } = renderHook(() =>
    useProjectActions({
      projectId: 'p1',
      narrow,
      composerRef: { current: composer },
      focusCanvas,
      canvasOpening: vi.fn(),
      compareOnCanvas: vi.fn(),
      setSheet,
      balanceUsd: 5,
      busy: false,
      goHome: vi.fn(),
    })
  )
  return { act: result, composer, setSheet, focusCanvas }
}

const layout = () => findProject('p1')?.layout

afterEach(() => {
  useBearDrawStore.setState({ projects: [] })
})

describe('wide card: the project remembers chat, canvas or both', () => {
  test('a project without a layout has its canvas closed, and the choice is saved', () => {
    const a = actions(false)
    expect(layout()).toBeUndefined()
    // 在画布里查看 opens the canvas next to the chat: it was closed
    act(() => a.act.current.parts.openCanvas(['n1']))
    expect(layout()).toBe('split')
    act(() => a.act.current.setLayout('chat'))
    expect(layout()).toBe('chat')
    expect(a.setSheet).not.toHaveBeenCalled()
  })

  test('editing a picture in a project without a layout keeps the canvas closed', () => {
    const a = actions(false)
    act(() => a.act.current.parts.editPicture('n1'))
    expect(a.composer.addRefs).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'i1', nodeId: 'n1' }),
    ])
    expect(layout()).toBeUndefined()
  })

  test('choosing the layout it already has does not touch the project', () => {
    const a = actions(false, 'split')
    const before = findProject('p1')
    act(() => a.act.current.setLayout('split'))
    expect(findProject('p1')).toBe(before)
  })

  test('在画布里查看 from chat only brings the canvas back next to the chat', () => {
    const a = actions(false, 'chat')
    act(() => a.act.current.parts.openCanvas(['n1']))
    expect(a.focusCanvas).toHaveBeenCalledWith(['n1'])
    expect(layout()).toBe('split')
  })

  test('在画布里查看 with the chat hidden keeps the canvas only', () => {
    const a = actions(false, 'canvas')
    act(() => a.act.current.parts.openCanvas(['n1']))
    expect(layout()).toBe('canvas')
  })

  test('editing a picture from canvas only brings the chat back with it in the box', () => {
    const a = actions(false, 'canvas')
    act(() => a.act.current.onEdit(['n1']))
    expect(a.composer.addRefs).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'i1', nodeId: 'n1', label: '首图' }),
    ])
    expect(a.composer.focus).toHaveBeenCalled()
    expect(layout()).toBe('split')
  })

  test('a picture tool: 接着改, then its sentence after what is typed', () => {
    const a = actions(false, 'canvas')
    act(() =>
      a.act.current.onEdit(['n1'], '把这张图变清晰，构图、文字和主体保持不变。')
    )
    expect(a.composer.addRefs).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'i1', nodeId: 'n1' }),
    ])
    expect(a.composer.appendText).toHaveBeenCalledWith(
      '把这张图变清晰，构图、文字和主体保持不变。'
    )
    expect(a.composer.focus).toHaveBeenCalled()
    expect(layout()).toBe('split')
  })

  test('a picture tool with no room for the picture: its sentence stays out too', () => {
    const a = actions(false, 'split')
    vi.mocked(a.composer.addRefs).mockReturnValue(false)
    act(() => a.act.current.onEdit(['n1'], '把这张图变清晰'))
    expect(a.composer.appendText).not.toHaveBeenCalled()
  })

  test('接着改 alone adds no text', () => {
    const a = actions(false, 'split')
    act(() => a.act.current.onEdit(['n1']))
    expect(a.composer.appendText).not.toHaveBeenCalled()
  })

  test('editing from both sides leaves the layout as it is', () => {
    const a = actions(false, 'split')
    act(() => a.act.current.onEdit(['n1']))
    expect(layout()).toBe('split')
  })
})

describe('narrow card: the canvas is a sheet over the chat', () => {
  test('showing the canvas opens the sheet and saves nothing', () => {
    const a = actions(true, 'chat')
    act(() => a.act.current.setLayout('canvas'))
    expect(a.setSheet).toHaveBeenLastCalledWith(true)
    expect(layout()).toBe('chat')
  })

  test('在画布里查看 opens the sheet', () => {
    const a = actions(true)
    act(() => a.act.current.parts.openCanvas(['n1']))
    expect(a.setSheet).toHaveBeenLastCalledWith(true)
    expect(layout()).toBeUndefined()
  })

  test('editing a picture closes the sheet so the box is in view', () => {
    const a = actions(true)
    act(() => a.act.current.onEdit(['n1']))
    expect(a.setSheet).toHaveBeenLastCalledWith(false)
    expect(a.composer.addRefs).toHaveBeenCalled()
  })

  test('a picture tool on a phone: the sheet closes on the box with the picture and the sentence', () => {
    const a = actions(true)
    act(() => a.act.current.onEdit(['n1'], '去掉这张图的背景'))
    expect(a.setSheet).toHaveBeenLastCalledWith(false)
    expect(a.composer.appendText).toHaveBeenCalledWith('去掉这张图的背景')
  })
})

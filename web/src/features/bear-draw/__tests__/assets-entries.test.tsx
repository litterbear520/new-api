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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { PlusMenu } from '../components/composer/bar-menus'
import { ComposerChips } from '../components/composer/composer-chips'
import { CanvasPane } from '../components/project/canvas-pane'
import type { BrandKit, Project } from '../types'
import { scene } from './canvas-fixture'

/*
 * The three places that opened the old brand kit dialog (L-18): the 「+」
 * menu's brand row, the brand chip's edit button and the canvas bar's
 * brand button. Each now opens 我的素材 in a new tab: the kit in use, or
 * the brand kits when none is.
 */

vi.mock('sonner', () => ({ toast: { warning: vi.fn() } }))

const UID = 7
const KIT: BrandKit = {
  name: '北屿',
  colors: ['#1F3A5F'],
  fonts: '',
  tone: '',
  points: [],
  logo: null,
  notes: '',
}
const project: Project = {
  id: 'p1',
  title: '海报',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: scene([]),
}

let opened: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  localStorage.clear()
  opened = vi.spyOn(window, 'open').mockReturnValue(null)
})
afterEach(() => {
  vi.restoreAllMocks()
  useBearDrawStore.setState({ uid: null, brandKit: null })
})

/** The brand kit in use is `active` (null: none), as 我的素材 notes it. */
function inUse(active: string | null, kit: BrandKit | null = KIT) {
  localStorage.setItem(
    `bear-draw.assets.${UID}`,
    JSON.stringify({ v: 1, activeBrand: active, sent: kit, logoOf: null })
  )
  useBearDrawStore.setState({ uid: UID, brandKit: kit })
}

const KIT_PAGE = '/draw?view=assets&kit=k-north'
const BRAND_TAB = '/draw?view=assets&tab=brand'

describe('the old brand kit entries open 我的素材 in a new tab', () => {
  test('「+」 menu: the kit in use, or the brand kits', async () => {
    const user = userEvent.setup()
    inUse(null, null)
    const menu = () => (
      <PlusMenu
        finalFocus={{ current: null }}
        canvas={false}
        onUpload={vi.fn()}
        onAssets={vi.fn()}
        onSkill={vi.fn()}
        onCanvas={vi.fn()}
      />
    )
    const view = render(menu())
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(
      await screen.findByRole('menuitem', { name: 'Set up a brand kit' })
    )
    expect(opened).toHaveBeenLastCalledWith(BRAND_TAB, '_blank', 'noopener')
    view.unmount()

    inUse('k-north')
    render(menu())
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(
      await screen.findByRole('menuitem', { name: 'Brand kit: 北屿' })
    )
    expect(opened).toHaveBeenLastCalledWith(KIT_PAGE, '_blank', 'noopener')
  })

  test('the brand chip’s edit button', async () => {
    const user = userEvent.setup()
    inUse('k-north')
    render(
      <ComposerChips
        skill={null}
        preset={null}
        onClearSkill={vi.fn()}
        onClearPreset={vi.fn()}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Edit the brand kit' }))
    expect(opened).toHaveBeenLastCalledWith(KIT_PAGE, '_blank', 'noopener')
  })

  test('the canvas bar’s brand button', async () => {
    const user = userEvent.setup()
    inUse('k-north')
    render(
      <CanvasPane
        project={project}
        dark={false}
        hidden={false}
        narrow={false}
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
    await user.click(screen.getByRole('button', { name: '北屿' }))
    expect(opened).toHaveBeenLastCalledWith(KIT_PAGE, '_blank', 'noopener')
  })

  test('another account’s kit in use is not this one’s', async () => {
    const user = userEvent.setup()
    inUse('k-north')
    useBearDrawStore.setState({ uid: 8 })
    render(
      <ComposerChips
        skill={null}
        preset={null}
        onClearSkill={vi.fn()}
        onClearPreset={vi.fn()}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Edit the brand kit' }))
    expect(opened).toHaveBeenLastCalledWith(BRAND_TAB, '_blank', 'noopener')
  })
})

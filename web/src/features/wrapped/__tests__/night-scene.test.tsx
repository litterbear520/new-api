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
import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import type { WrappedState } from '../api'
import { NightScene } from '../components/night-scene'
import { makeReport } from './fixture'

const close = vi.fn()
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }))
vi.mock('@/components/liquid-glass/glass-toast', () => ({
  GlassToaster: () => null,
}))
vi.mock('../components/reward-overlay', () => ({ RewardOverlay: () => null }))
// the reward stands open from the start
vi.mock('../components/reward-history', () => ({
  useRewardHistory: () => [true, vi.fn(), close],
}))
vi.mock('../night/load', () => ({ nightTickets: () => ({}) }))
// the page: one save sheet, left open under the reward
vi.mock('../night/ride.js', () => ({
  mountNight: (root: HTMLElement) => {
    const sheet = document.createElement('dialog')
    sheet.setAttribute('open', '')
    root.append(sheet)
    return { setReward: vi.fn(), rewardShown: () => true, destroy: vi.fn() }
  },
}))

// the test DOM has dialogs without their close()
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open')
}

const state = {
  report: makeReport(),
  eligible: true,
  open: true,
  round: null,
} as unknown as WrappedState

afterEach(() => close.mockClear())

describe('the night train page’s host with the reward open', () => {
  test('a save sheet left open under the reward closes', () => {
    const { container } = render(
      <NightScene uid={12} state={state} fetchedAt={Date.now()} />
    )
    expect(container.querySelector('dialog')?.open).toBe(false)
  })

  test('Escape closes the reward unless the reward used it', () => {
    render(<NightScene uid={12} state={state} fetchedAt={Date.now()} />)
    const used = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    })
    used.preventDefault()
    act(() => void dispatchEvent(used))
    expect(close).not.toHaveBeenCalled()
    act(
      () => void dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    )
    expect(close).toHaveBeenCalledTimes(1)
  })
})

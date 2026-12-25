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
import { afterEach, describe, expect, test } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { DEFAULT_PREFS } from '../constants'
import { plannerModel, setAgentModels } from '../lib/agent/run'

afterEach(() => {
  setAgentModels([])
  useBearDrawStore.setState({ prefs: { ...DEFAULT_PREFS } })
})

describe('the planner on 最新', () => {
  test('is GPT-6.3 Astra when the account has it', () => {
    setAgentModels(['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra'])
    expect(plannerModel()).toBe('gpt-6.3-astra')
  })

  test('is GPT-6.2 Sol on an account without GPT-6.3 Astra', () => {
    setAgentModels(['gpt-6-luna', 'gpt-6.2-sol'])
    expect(plannerModel()).toBe('gpt-6.2-sol')
  })

  test('a planner picked by hand stays first', () => {
    setAgentModels(['gpt-6.2-sol', 'gpt-6.3-astra'])
    useBearDrawStore.getState().setPrefs({ brain: 'gpt-6.2-sol' })
    expect(plannerModel()).toBe('gpt-6.2-sol')
  })
})

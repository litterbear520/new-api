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
import { describe, expect, test } from 'vitest'

import { switchedText } from '../lib/agent/run'

describe('the line shown after the planner moves off the picked model', () => {
  test('a model the account cannot use is not called busy', () => {
    expect(switchedText('gpt-6.2-sol', 'gpt-6-luna', 'model')).toEqual({
      key: '{{from}} is not available, switched to {{to}}',
      params: { from: 'gpt-6.2-sol', to: 'gpt-6-luna' },
    })
  })

  test.each(['busy', 'upstream', 'network', null])(
    'a %s failure keeps the busy wording',
    (kind) => {
      expect(switchedText('gpt-6.2-sol', 'gpt-6-luna', kind).key).toBe(
        '{{from}} is busy right now, switched to {{to}}'
      )
    }
  )
})

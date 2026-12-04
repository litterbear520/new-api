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
import { render } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { z } from 'zod'

import { Route } from '@/routes/_authenticated/draw'

vi.mock('@/features/bear-draw', () => ({
  BearDraw: () => <div data-testid='draw' />,
}))

afterEach(() => vi.restoreAllMocks())

function pageScrollFor(search: Record<string, string>) {
  vi.spyOn(Route, 'useSearch').mockReturnValue(search as never)
  const Page = Route.options.component
  if (!Page) throw new Error('no page')
  const { container, unmount } = render(<Page />)
  const on = container
    .querySelector('[data-slot="main"]')
    ?.hasAttribute('data-page-scroll')
  unmount()
  return on
}

test('the home and the skills scroll as pages, a project fits the screen', () => {
  expect(pageScrollFor({})).toBe(true)
  expect(pageScrollFor({ view: 'skills' })).toBe(true)
  expect(pageScrollFor({ p: 'a-project' })).toBe(false)
})

// The live build's schema (my-ui dd335ea97), for a link made by this one.
const liveSchema = z.object({
  p: z.string().optional().catch(undefined),
  view: z.enum(['skills', 'assets']).optional().catch(undefined),
  tab: z.string().optional().catch(undefined),
  skill: z.string().optional().catch(undefined),
  kit: z.string().optional().catch(undefined),
})

test('an idea’s window and a library search are kept in the address', () => {
  const schema = Route.options.validateSearch as z.ZodType
  expect(schema.parse({ idea: 'g1' })).toEqual({ idea: 'g1' })
  expect(schema.parse({ view: 'skills', q: '主图' })).toEqual({
    view: 'skills',
    q: '主图',
  })
  // something else there reads as none, not as an error
  expect(schema.parse({ idea: 3, q: ['x'] })).toEqual({})
})

test('the live build opens the same links as its plain home and library', () => {
  expect(liveSchema.parse({ idea: 'g1' })).toEqual({})
  expect(liveSchema.parse({ view: 'skills', q: '主图' })).toEqual({
    view: 'skills',
  })
})

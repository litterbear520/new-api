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
import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { Main } from '@/components/layout'
import { BearDraw } from '@/features/bear-draw'
import { isSidebarModuleEnabled } from '@/lib/nav-modules'

const drawSearchSchema = z.object({
  // the open project
  p: z.string().optional().catch(undefined),
  // the skills library or 我的素材, its tab, an open skill or kit
  view: z.enum(['skills', 'assets']).optional().catch(undefined),
  tab: z.string().optional().catch(undefined),
  skill: z.string().optional().catch(undefined),
  kit: z.string().optional().catch(undefined),
  // on the home page, the idea whose 开始制作 window is open
  idea: z.string().optional().catch(undefined),
  // in the skills library, what is searched for
  q: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_authenticated/draw/')({
  validateSearch: drawSearchSchema,
  beforeLoad: () => {
    if (!isSidebarModuleEnabled('chat', 'draw')) {
      throw redirect({ to: '/dashboard' })
    }
  },
  component: DrawPage,
})

function DrawPage() {
  const search = Route.useSearch()
  // the home, the skills and 我的素材 go under the site bar; a project fits the screen
  return (
    <Main className='p-0' pageScroll={!search.p}>
      <BearDraw search={search} />
    </Main>
  )
}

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
import { ChevronDown } from 'lucide-react'
import { Fragment, lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { HomeToolId } from '@/stores/bear-draw-store'

import { HOME_TOOLS, homeToolName, moreTools } from '../../lib/tool-words'
import { TOOL_ICONS } from './tool-icons'

// Loaded the first time a tool is picked.
const ToolWindow = lazy(() => import('./tool-window'))

/** A touch screen: 拆分图层 would open on a narrow card, where it cannot work. */
const touchFirst = () =>
  window.matchMedia?.('(pointer: coarse)').matches ?? false

/**
 * 「图片工具：」 (H-29, H-32): three tools, then 更多 with the rest, in two
 * groups: what changes the picture on the canvas, then what the bear
 * redraws. A tool
 * opens its own window (tool-window.tsx) to pick the picture it starts
 * with; a picture picked in one tool's window never shows in another's.
 */
export function ToolRow() {
  const { t } = useTranslation()
  const [tool, setTool] = useState<HomeToolId | null>(null)
  const [open, setOpen] = useState(false)
  const choose = (id: HomeToolId) => {
    setTool(id)
    setOpen(true)
  }
  return (
    <div className='bd-row bd-row-tools'>
      <span className='bd-row-l'>{t('Picture tools:')}</span>
      <div className='bd-row-items'>
        {HOME_TOOLS.map((id) => {
          const Icon = TOOL_ICONS[id]
          return (
            <button
              key={id}
              type='button'
              className='bd-pill'
              onClick={() => choose(id)}
            >
              <Icon aria-hidden='true' />
              {homeToolName(t, id)}
            </button>
          )
        })}
        <DropdownMenu>
          <DropdownMenuTrigger className='bd-pill'>
            {t('More')}
            <ChevronDown aria-hidden='true' />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='start' className='bd-pmenu w-56'>
            {moreTools(touchFirst()).map((group, i) => (
              <Fragment key={group[0]}>
                {i > 0 && <DropdownMenuSeparator />}
                {group.map((id) => {
                  const Icon = TOOL_ICONS[id]
                  return (
                    <DropdownMenuItem key={id} onClick={() => choose(id)}>
                      <Icon aria-hidden='true' />
                      {homeToolName(t, id)}
                    </DropdownMenuItem>
                  )
                })}
              </Fragment>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {tool && (
        <Suspense fallback={null}>
          <ToolWindow
            key={tool}
            tool={tool}
            open={open}
            onOpenChange={setOpen}
          />
        </Suspense>
      )}
    </div>
  )
}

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
import { Link } from '@tanstack/react-router'
import { Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { useAuthStore } from '@/stores/auth-store'

import { knownWithout, showsRow } from './offer'
import { useWrapped } from './use-wrapped'

/** 2026 年度回顾 in the console's sidebar: while it is offered, and while a pick is still going */
export function WrappedSidebarRow() {
  const uid = useAuthStore((s) => s.auth.user?.id)
  const now = Date.now()
  // past the claim window too: a pick may still have its shop or payouts ahead
  const ask = !!uid && !knownWithout(uid, now)
  const { data } = useWrapped(uid, ask)
  if (!ask || !showsRow(data, now)) return null
  return <Row />
}

function Row() {
  const { t } = useTranslation()
  const { setOpenMobile } = useSidebar()
  const label = t('2026 Year in Review')
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          tooltip={label}
          render={
            <Link
              to='/wrapped'
              data-wrapped-row=''
              onClick={() => setOpenMobile(false)}
            />
          }
        >
          <Sparkles className='shrink-0' aria-hidden='true' />
          <span className='min-w-0 flex-1 truncate'>{label}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

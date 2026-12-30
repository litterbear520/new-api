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

import { WrappedPage } from '@/features/wrapped/components/wrapped-page'
import { fetchCardFonts } from '@/features/wrapped/font-fetch'
import { resolveAuthentication } from '@/lib/auth-session'
import { useAuthStore } from '@/stores/auth-store'

/** 2026 年度回顾: full screen, outside the console's layout */
export const Route = createFileRoute('/wrapped')({
  beforeLoad: async ({ location }) => {
    // the cards' font, as early as can be: on the link's hover or touch
    // (preload on intent) and at once on a load of /wrapped
    void fetchCardFonts().catch(() => undefined)
    // as /_authenticated does: a public page may have skipped the refresh
    await resolveAuthentication()
    const { auth } = useAuthStore.getState()
    if (!auth.user || !auth.accessToken) {
      throw redirect({ to: '/sign-in', search: { redirect: location.href } })
    }
  },
  component: WrappedPage,
})

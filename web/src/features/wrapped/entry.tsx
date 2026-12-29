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
import { useEffect, useState, type ReactNode } from 'react'

import { useAuthStore } from '@/stores/auth-store'

import { knownWithout } from './offer'

type Host = (props: { uid: number }) => ReactNode

/**
 * The year in review's dialog, mounted once at the root. It arrives in its
 * own chunk after the page has loaded and gone idle, so it costs the first
 * paint nothing; for an account known to have nothing to show (offer.ts
 * noteAnswer), it loads nothing at all. Past the claim window it opens no
 * dialog, but its answer still keeps the sidebar row for a pick in progress.
 */
export function WrappedEntry() {
  const uid = useAuthStore((s) => s.auth.user?.id)
  const on = !!uid && !knownWithout(uid, Date.now())
  const [Host, setHost] = useState<Host | null>(null)

  useEffect(() => {
    if (!on) return
    let live = true
    let idle = 0
    const load = () => {
      import('./host')
        .then((mod) => {
          if (live) setHost(() => mod.WrappedHost)
        })
        // an offer that fails to load is simply not there
        .catch(() => {})
    }
    const whenIdle = () => {
      if (typeof window.requestIdleCallback === 'function') {
        idle = window.requestIdleCallback(load, { timeout: 4000 })
      } else {
        idle = window.setTimeout(load, 1200)
      }
    }
    if (document.readyState === 'complete') whenIdle()
    else window.addEventListener('load', whenIdle, { once: true })
    return () => {
      live = false
      window.removeEventListener('load', whenIdle)
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idle)
      }
      window.clearTimeout(idle)
    }
  }, [on])

  if (!on || !uid || !Host) return null
  return <Host key={uid} uid={uid} />
}

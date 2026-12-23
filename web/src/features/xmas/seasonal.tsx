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
import { Component, useEffect, useState, type ReactNode } from 'react'

import { useSeason, type Season } from './season'

type Layer = (props: { season: Season }) => ReactNode

/** A decoration that breaks leaves the page as it was */
class Quiet extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  render() {
    return this.state.broken ? null : this.props.children
  }
}

/**
 * The Christmas season, mounted once at the root. Everything but the logo's
 * hat arrives in its own chunk after the page has loaded and gone idle, so it
 * costs the first paint nothing; out of season it loads nothing at all.
 */
export function Seasonal() {
  const season = useSeason()
  const on = season.decor || season.gift
  const [Layer, setLayer] = useState<Layer | null>(null)

  useEffect(() => {
    if (!on) return
    let live = true
    let idle = 0
    const load = () => {
      import('./layer')
        .then((mod) => {
          if (live) setLayer(() => mod.Layer)
        })
        // a decoration that fails to load is simply not there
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

  if (!on || !Layer) return null
  return (
    <Quiet>
      <Layer season={season} />
    </Quiet>
  )
}

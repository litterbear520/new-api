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
import { Snowflake } from 'lucide-react'
import { Fragment, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { setSnowing, useXmasStore } from './store'

/** Flakes on screen at any moment, per depth; phones show half */
const FLAKES_PER_DEPTH = 12

/** Same sky on every visit: Park-Miller, seeded */
function seeded(seed: number) {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}

/**
 * A sparse snowfall in three depths; near flakes are larger, brighter and
 * faster, and the wind takes them further. Every flake of a depth falls at
 * one speed, so one animation moves the whole depth: the home page under it
 * draws a frame 60 times a second, and each running animation costs a style
 * update in every one of them (36 separate flakes took 9% of the main
 * thread there, three depths take 3%, and the frame rate stays at 60). A
 * page at rest draws no frames of its own, and the snow over it takes 0.2%.
 */
const DEPTHS = [
  { size: 2, opacity: 0.4, seconds: 34, wind: -3 },
  { size: 3, opacity: 0.6, seconds: 23, wind: -6 },
  { size: 5, opacity: 0.82, seconds: 15, wind: -10 },
].map((depth, at) => {
  const random = seeded(2026 + at)
  return {
    seconds: depth.seconds,
    drift: {
      '--d': `${depth.seconds}s`,
      '--wind': `${depth.wind}vw`,
      // each depth starts somewhere else in its fall
      '--delay': `${(-random() * depth.seconds).toFixed(1)}s`,
    } as CSSProperties,
    flakes: Array.from({ length: FLAKES_PER_DEPTH }, (_, id) => ({
      id,
      style: {
        // wider than the screen: the wind carries flakes in from the side
        '--x': `${(random() * 116 - 4).toFixed(1)}vw`,
        '--y': `${(random() * 100).toFixed(1)}vh`,
        '--s': `${depth.size + Math.round(random())}px`,
        '--o': (depth.opacity + random() * 0.15).toFixed(2),
      } as CSSProperties,
    })),
  }
})

/**
 * Snow over every page, and over the night pages Santa's sleigh crossing
 * the sky now and then. Only `translate` and `opacity` move, on four
 * elements in all; with reduced motion nothing is drawn. Motion that starts
 * by itself and runs on needs a way to stop it (WCAG 2.2.2): the button in
 * the corner, or where a corner button would cover the page's own controls,
 * the switch in the console's sidebar.
 */
export function Sky(props: { night: boolean; corner: boolean }) {
  const { t } = useTranslation()
  const snowing = useXmasStore((s) => s.snowing)
  const night = props.night ? '' : undefined
  const label = snowing ? t('Stop the snow') : t('Let it snow')

  return (
    <>
      {snowing && (
        <div className='xm-sky' data-night={night} aria-hidden='true'>
          {props.night && <i className='xm-sleigh' />}
          {DEPTHS.map((depth) => (
            <div key={depth.seconds} className='xm-drift' style={depth.drift}>
              {depth.flakes.map((flake) => (
                // twice, one screen apart: as one leaves, its twin arrives
                <Fragment key={flake.id}>
                  <i className='xm-snow' style={flake.style} />
                  <i className='xm-snow' data-twin='' style={flake.style} />
                </Fragment>
              ))}
            </div>
          ))}
        </div>
      )}
      {props.corner && (
        <button
          type='button'
          className='xm-snow-toggle'
          data-night={night}
          data-on={snowing ? '' : undefined}
          aria-label={label}
          title={label}
          onClick={() => setSnowing(!snowing)}
        >
          <Snowflake aria-hidden='true' />
        </button>
      )}
    </>
  )
}

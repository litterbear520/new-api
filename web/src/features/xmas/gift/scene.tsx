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
import type { CSSProperties, ReactNode } from 'react'

const C = {
  bear: '#D97757',
  ear: '#EFA585',
  cream: '#FBE9DA',
  ink: '#1F1A17',
  red: '#D5362F',
  redL: '#E5544B',
  redD: '#A9241F',
  gold: '#F4BE3C',
  goldD: '#C98A1B',
  goldL: '#FFE08A',
  green: '#2E7D5B',
  greenD: '#236347',
  greenL: '#3C9870',
  snow: '#F6F3EE',
  trunk: '#7A4A2E',
  teal: '#2B8C83',
  tealD: '#1F6E67',
}

type Box = [x: number, y: number, w: number, h: number, fill: string]

function Boxes(props: { of: Box[] }): ReactNode {
  return props.of.map(([x, y, width, height, fill]) => (
    <rect key={`${x},${y},${fill}`} {...{ x, y, width, height, fill }} />
  ))
}

/** Custom properties for one moving piece */
const vars = (set: Record<string, string>) => set as CSSProperties

/** Same numbers on every visit: Park-Miller, seeded */
function seeded(seed: number) {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}

const random = seeded(7)

const FLAKES = Array.from({ length: 16 }, (_, i) =>
  vars({
    '--x': `${(random() * 100).toFixed(1)}%`,
    '--s': `${[2, 2, 3, 3, 4][i % 5]}px`,
    '--o': (0.35 + random() * 0.55).toFixed(2),
    '--d': `${(5 + random() * 5).toFixed(1)}s`,
    '--delay': `${(-random() * 10).toFixed(1)}s`,
    '--dx': `${((random() - 0.5) * 40).toFixed(0)}px`,
  })
)

const BIT_COLORS = [C.gold, C.goldL, C.redL, C.cream, C.greenL, '#fff']

/** Confetti out of the opened box: up and outward, then down */
const BITS = Array.from({ length: 26 }, (_, i) => {
  const angle = -Math.PI / 2 + (random() - 0.5) * 2.3
  const reach = 70 + random() * 110
  return vars({
    '--s': `${[4, 5, 6][i % 3]}px`,
    '--c': BIT_COLORS[i % BIT_COLORS.length],
    '--tx': `${(Math.cos(angle) * reach).toFixed(0)}px`,
    '--ty': `${(Math.sin(angle) * reach + 40).toFixed(0)}px`,
    '--r': `${(random() * 540 - 270).toFixed(0)}deg`,
    '--d': `${(0.9 + random() * 0.6).toFixed(2)}s`,
    '--delay': `${(0.1 + random() * 0.15).toFixed(2)}s`,
  })
})

/** 5 × 7 block digits, in the bear's own style */
const GLYPHS: Record<string, string[]> = {
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.###.', '....#', '....#', '.###.'],
}

/** The amount in gold blocks, centred on `cx` and standing on `bottom` */
function Amount(props: { text: string; cx: number; bottom: number }) {
  const chars = [...props.text].filter((char) => GLYPHS[char])
  // three characters fit at 2 units a block; longer amounts shrink to fit
  const unit = Math.min(2, 36 / (chars.length * 6 - 1))
  const x0 = props.cx - ((chars.length * 6 - 1) * unit) / 2
  const y0 = props.bottom - 7 * unit
  const blocks = (dy: number, fill: string) =>
    chars.flatMap((char, i) =>
      GLYPHS[char].flatMap((row, ry) =>
        [...row].map((cell, rx) => {
          if (cell !== '#') return null
          const x = x0 + (i * 6 + rx) * unit
          const y = y0 + ry * unit + dy
          return (
            <rect
              key={`${fill}${x},${y}`}
              {...{ x, y, fill }}
              width={unit}
              height={unit}
            />
          )
        })
      )
    )
  return (
    <g className='xm-amount'>
      {blocks(unit * 0.55, C.goldD)}
      {blocks(0, C.gold)}
    </g>
  )
}

const GROUND: Box[] = [
  [0, 50, 96, 12, C.snow],
  [0, 48.5, 30, 1.5, C.snow],
  [42, 48.5, 36, 1.5, C.snow],
  [6, 47, 15, 1.5, C.snow],
  [51, 47, 21, 1.5, C.snow],
  [84, 48.5, 12, 1.5, C.snow],
]

const TREE: Box[] = [
  [7.5, 27, 3, 3, C.trunk],
  [0, 21, 18, 6, C.greenD],
  [1.5, 15, 15, 6, C.green],
  [3, 9, 12, 6, C.greenD],
  [4.5, 4.5, 9, 4.5, C.green],
  [6, 1.5, 6, 3, C.greenD],
  [0, 19.5, 3, 1.5, C.snow],
  [12, 19.5, 6, 1.5, C.snow],
  [1.5, 13.5, 4.5, 1.5, C.snow],
  [10.5, 7.5, 4.5, 1.5, C.snow],
  [4.5, 3, 3, 1.5, C.snow],
  [7.5, -1.5, 3, 3, C.gold],
  [6, 0, 6, 1.5, C.gold],
]

/** The tree's lights: x, y, colour, and how far into its blink it starts */
const LIGHTS: [number, number, string, string][] = [
  [4.5, 22.5, C.redL, '0s'],
  [10.5, 24, C.goldL, '-.9s'],
  [13.5, 16.5, C.redL, '-.5s'],
  [6, 17.5, C.goldL, '-1.3s'],
  [9, 11, C.redL, '-.2s'],
  [7.5, 6, C.goldL, '-1.1s'],
]

const HAT: Box[] = [
  [9, 2.25, 6, 2.25, C.red],
  [9.75, 0.75, 6, 1.5, C.red],
  [11.25, -0.75, 6, 1.5, C.red],
  [14.25, -2.25, 4.5, 1.5, C.red],
  [17.25, -0.75, 3, 3, C.cream],
  [8.25, 4.5, 7.5, 1.9, C.cream],
]

const BOX: Box[] = [
  [1.5, 7.5, 18, 12, C.red],
  [1.5, 7.5, 18, 1.5, C.redD],
  [9, 7.5, 3, 12, C.gold],
  [9, 7.5, 3, 1.5, C.goldD],
]

const LID: Box[] = [
  [0, 3, 21, 4.5, C.redL],
  [9, 3, 3, 4.5, C.gold],
  [6, 0, 3, 3, C.gold],
  [12, 0, 3, 3, C.gold],
  [9, 1.5, 3, 1.5, C.goldD],
]

const SMALL_GIFT: Box[] = [
  [0, 3, 10.5, 7.5, C.teal],
  [0, 3, 10.5, 1.5, C.tealD],
  [4.5, 3, 1.5, 7.5, C.cream],
  [-0.75, 0, 12, 3, C.teal],
  [4.5, 0, 1.5, 3, C.cream],
  [3, -1.5, 1.5, 1.5, C.cream],
  [6, -1.5, 1.5, 1.5, C.cream],
]

/**
 * Christmas Eve in blocks: the bear in its hat beside a tree, and the gift.
 * The card's `data-state` (idle, opening, open) drives every motion from CSS;
 * with reduced motion the pieces go straight to where they end.
 */
export function Scene(props: { amount: string }) {
  return (
    <div className='xm-scene' aria-hidden='true'>
      <div className='xm-stars' />
      <div className='xm-glow' />
      <svg viewBox='0 0 96 56' shapeRendering='crispEdges'>
        <Boxes of={GROUND} />
        <g transform='translate(5 19.5)'>
          <Boxes of={TREE} />
          {LIGHTS.map(([x, y, fill, delay]) => (
            <rect
              key={`${x},${y}`}
              className='xm-light'
              style={vars({ '--delay': delay })}
              x={x}
              y={y}
              width={1.5}
              height={1.5}
              fill={fill}
            />
          ))}
        </g>
        <g transform='translate(77 38)'>
          <Boxes of={SMALL_GIFT} />
        </g>
        <g transform='translate(21 27.5)'>
          <g className='xm-piece xm-bear'>
            <path
              fill={C.bear}
              d='M3 6h18v12.08H3zM4.5 18h3v3h-3zM16.5 18h3v3h-3zM3 4.5h6V6H3zM4.5 3h3v1.5h-3zM15 4.5h6V6h-6zM16.5 3h3v1.5h-3z'
            />
            <g className='xm-piece xm-arm'>
              <path fill={C.bear} d='M0 11.95h3v3.1H0zM21 11.95h3v3.1h-3z' />
            </g>
            <path fill={C.ear} d='M4.5 4.5h3V6h-3zM16.5 4.5h3V6h-3z' />
            <path fill={C.cream} d='M9.75 11.95h4.5v3.1h-4.5z' />
            <path fill={C.ink} d='M10.875 11.95h2.25v1.35h-2.25z' />
            {/* looking at the gift, not at you */}
            <rect
              className='xm-eye'
              fill={C.ink}
              x={6.75}
              y={9.1}
              width={1.49}
              height={2.85}
            />
            <rect
              className='xm-eye'
              fill={C.ink}
              x={17.25}
              y={9.1}
              width={1.49}
              height={2.85}
            />
            <Boxes of={HAT} />
          </g>
        </g>
        <Amount text={props.amount} cx={61} bottom={27} />
        <g transform='translate(50.5 28.5)'>
          <g className='xm-piece xm-gift'>
            <Boxes of={BOX} />
            <g className='xm-piece xm-lid'>
              <Boxes of={LID} />
            </g>
          </g>
        </g>
      </svg>
      {FLAKES.map((style, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <i key={i} className='xm-flake' style={style} />
      ))}
      {BITS.map((style, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <i key={i} className='xm-bit' style={style} />
      ))}
    </div>
  )
}

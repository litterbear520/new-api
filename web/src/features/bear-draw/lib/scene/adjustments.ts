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
import type { AdjustKey, Adjustments } from '../../types'

/*
 * 调色's settings (T-21 … T-24, T-28): its sliders in the panel's groups
 * and order, each with its range, as the replica read them from the
 * public client (studio/image-adjust.js adjustmentGroups). The pixels are
 * image-adjust.ts, loaded only when they are needed.
 */

export type AdjustGroup = 'light' | 'color' | 'detail' | 'effects'

/** Each group's sliders with their lowest value; every one goes up to 100. */
export const ADJUST_GROUPS: ReadonlyArray<
  readonly [AdjustGroup, ReadonlyArray<readonly [AdjustKey, number]>]
> = [
  [
    'light',
    [
      ['light', -100],
      ['exposure', -100],
      ['contrast', -100],
      ['highlights', -100],
      ['shadows', -100],
      ['whites', -100],
      ['blacks', -100],
    ],
  ],
  [
    'color',
    [
      ['vibrance', -100],
      ['saturation', -100],
      ['temperature', -100],
      ['tint', -100],
    ],
  ],
  [
    'detail',
    [
      ['sharpness', 0],
      ['clarity', 0],
      ['grain', 0],
    ],
  ],
  [
    'effects',
    [
      ['vignette', -100],
      ['softLight', 0],
      ['glow', 0],
    ],
  ],
]

const LOWEST: ReadonlyMap<string, number> = new Map(
  ADJUST_GROUPS.flatMap(([, sliders]) => sliders)
)

/** Every slider, in the panel's order. */
const ADJUST_KEYS = [...LOWEST.keys()] as AdjustKey[]

/** The lowest value of a slider (the highest is 100). */
export const lowestOf = (key: AdjustKey): number => LOWEST.get(key) ?? 0

/**
 * The settings as kept: the sliders this build knows, each a whole number
 * in its range and not 0; undefined when none is left. Anything else is
 * dropped (T-28).
 */
export function adjustmentsOf(raw: unknown): Adjustments | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return undefined
  }
  const out: Adjustments = {}
  let kept = 0
  for (const [key, v] of Object.entries(raw)) {
    const low = LOWEST.get(key)
    if (low === undefined || typeof v !== 'number') continue
    if (!Number.isInteger(v) || v < low || v > 100 || v === 0) continue
    out[key as AdjustKey] = v
    kept++
  }
  return kept ? out : undefined
}

/** Any slider moved: an empty or all-zero set is no 调色 (T-28). */
export function hasAdjustments(a: Adjustments | undefined): a is Adjustments {
  return !!a && Object.values(a).some((v) => !!v)
}

/** Kept as it is: adjustmentsOf drops nothing from it. */
export function keptAdjustments(raw: unknown): boolean {
  const a = adjustmentsOf(raw)
  return !!a && Object.keys(a).length === Object.keys(raw as object).length
}

/** The same settings, a missing slider being 0. */
export function sameAdjustments(a?: Adjustments, b?: Adjustments): boolean {
  if (a === b) return true
  return ADJUST_KEYS.every((k) => (a?.[k] ?? 0) === (b?.[k] ?? 0))
}

/** The settings as one text, the same for the same settings. */
export function adjustmentsText(a: Adjustments): string {
  return ADJUST_KEYS.flatMap((k) => (a[k] ? [`${k}:${a[k]}`] : [])).join(',')
}

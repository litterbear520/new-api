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
import type { BrandKit, ImageRef } from '../types'

/*
 * The brand kit as `bear-draw.brand.<uid>` holds it. Builds from before
 * selling points and notes were kept (and the old brand dialog) left
 * fields out; the page reads it with every field, and leaves the key's
 * bytes as they were written.
 */

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
const text = (v: unknown) => (typeof v === 'string' ? v : '')

/** A brand kit as stored by any build (older ones lack fields), or null. */
export function brandOf(v: unknown): BrandKit | null {
  if (typeof v !== 'object' || v === null) return null
  const b = v as Record<string, unknown>
  const logo = b.logo as Partial<ImageRef> | null | undefined
  return {
    name: text(b.name),
    colors: strings(b.colors),
    fonts: text(b.fonts),
    tone: text(b.tone),
    points: strings(b.points),
    logo:
      typeof logo?.id === 'string'
        ? {
            id: logo.id,
            w: Number(logo.w) || 0,
            h: Number(logo.h) || 0,
            ...(logo.clear ? { clear: true } : {}),
          }
        : null,
    notes: text(b.notes),
  }
}

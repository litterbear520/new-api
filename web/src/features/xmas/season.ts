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
import { useEffect, useState } from 'react'

/** The hat, the snow and the sleigh come down by themselves at this moment */
export const DECOR_END = Date.parse('2026-12-28T00:00:00+08:00')
/** pay-bridge hands the gift out until this moment; nobody asks after it */
export const GIFT_END = Date.parse('2027-01-01T00:00:00+08:00')

/** `on` shows the decorations past their end, `off` hides the whole season */
export const PREVIEW_KEY = 'xmas26:preview'

/** `off` once the visitor has stopped the snow; it stays stopped */
export const SNOW_KEY = 'xmas26:snow'

/** The logo file the hat is drawn for: the bear on its 24-unit grid */
const BEAR_LOGO = /\/logo\.png(?:\?.*)?$/

export function wearsHat(logo: string): boolean {
  return BEAR_LOGO.test(logo)
}

/** Pages in the middle of something: the gift waits for the next page */
const BUSY_PAGES =
  /^\/(setup|sign-in|sign-up|register|reset|forgot-password|otp|oauth|user|wrapped)(\/|$)/

export function mayInterrupt(pathname: string): boolean {
  return !BUSY_PAGES.test(pathname)
}

/** Pages where a picture is being judged: no flakes across it */
const CLEAR_PAGES = /^\/draw(\/|$)/

export function snowsOn(pathname: string): boolean {
  return !CLEAR_PAGES.test(pathname)
}

export interface Season {
  /** The hat, the snow and the sleigh */
  decor: boolean
  /** Whether to ask pay-bridge about the 圣诞礼物 */
  gift: boolean
}

function readPreview(): string | null {
  try {
    return window.localStorage.getItem(PREVIEW_KEY)
  } catch {
    return null
  }
}

export function seasonAt(now: number, preview: string | null): Season {
  if (preview === 'off') return { decor: false, gift: false }
  return { decor: preview === 'on' || now < DECOR_END, gift: now < GIFT_END }
}

/** setTimeout fires at once for a delay past 2^31 ms */
const LONGEST_TIMER = 2_000_000_000

/** What of the season is on now; flips by itself when a part ends */
export function useSeason(): Season {
  const [season, setSeason] = useState(() =>
    seasonAt(Date.now(), readPreview())
  )
  useEffect(() => {
    const now = Date.now()
    const next = [DECOR_END, GIFT_END].find((at) => at > now)
    if (next === undefined || next - now > LONGEST_TIMER) return
    const timer = window.setTimeout(
      () => setSeason(seasonAt(Date.now(), readPreview())),
      next - now + 1000
    )
    return () => window.clearTimeout(timer)
  }, [season])
  return season
}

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
import { claimEnd, type WrappedState } from './api'

/**
 * When the console offers the year in review: the dialog that opens by
 * itself once per tab, until the claim window ends; the sidebar row, until
 * then and, for an account that picked, until the pick's last window ends
 * and everything of it is settled.
 */

/** Pages in the middle of something, and the review itself: no dialog there */
const BUSY_PAGES =
  /^\/(setup|sign-in|sign-up|register|reset|forgot-password|otp|oauth|user|wrapped)(\/|$)/

export function mayInterrupt(pathname: string): boolean {
  return !BUSY_PAGES.test(pathname)
}

/** The row and the page exist for this account now */
export function isOffered(
  state: WrappedState | null | undefined,
  now: number
): boolean {
  return !!state?.eligible && !!state.report && now < claimEnd(state)
}

/**
 * A pick that still has something to do or to come: a window to act in (the
 * shop, the hedge), a payout not due or not sent, a feeding or use window not
 * settled. From pay-bridge's dates and states, not from the claim window.
 */
export function hasLiveRound(
  state: WrappedState | null | undefined,
  now: number
): boolean {
  const r = state?.round
  if (!state?.eligible || !state.report || !r?.picked) return false
  return now < r.until_at * 1000 || r.unsettled
}

/** The sidebar row: offered, or a pick that is still going */
export function showsRow(
  state: WrappedState | null | undefined,
  now: number
): boolean {
  return isOffered(state, now) || hasLiveRound(state, now)
}

/** The dialog opens by itself: offered, not yet picked, not seen in this tab */
export function shouldAutoOpen(input: {
  state: WrappedState | null | undefined
  now: number
  pathname: string
  shown: boolean
}): boolean {
  if (input.shown || !mayInterrupt(input.pathname)) return false
  if (!isOffered(input.state, input.now)) return false
  return !input.state?.round?.picked
}

/** Once per browser tab and account */
const shownKey = (uid: number) => `wrapped26:shown:${uid}`

export function wasShown(uid: number): boolean {
  try {
    return window.sessionStorage.getItem(shownKey(uid)) === '1'
  } catch {
    return false
  }
}

export function markShown(uid: number) {
  try {
    window.sessionStorage.setItem(shownKey(uid), '1')
  } catch {
    // private mode: it may open again on the next page
  }
}

/**
 * An account pay-bridge said has nothing for is not asked again for a while:
 * the console would otherwise ask on every page load for nothing. How long
 * depends on how settled the answer is: no review (eligible: false), or a
 * claim window and a pick that are both over, hold for 12 hours; the feature
 * off or not open to this account yet ({wrapped: null}) only for 5 minutes,
 * as a staged opening may reach the account any moment. The key holds the
 * moment the answer stops counting.
 */
const NONE_KEY = (uid: number) => `wrapped26:none:${uid}`
export const NONE_TTL_MS = 12 * 60 * 60 * 1000
export const OFF_TTL_MS = 5 * 60 * 1000

export function knownWithout(uid: number, now: number): boolean {
  try {
    const until = Number(window.localStorage.getItem(NONE_KEY(uid)))
    return Number.isFinite(until) && now < until
  } catch {
    return false
  }
}

function rememberWithout(uid: number, until: number) {
  try {
    window.localStorage.setItem(NONE_KEY(uid), String(until))
  } catch {
    // private mode: asked again next time
  }
}

export function forgetWithout(uid: number) {
  try {
    window.localStorage.removeItem(NONE_KEY(uid))
  } catch {
    // nothing stored
  }
}

/**
 * What a fresh answer says about asking again: nothing to show remembers
 * for its time, anything to show clears what was remembered. A 401 says
 * nothing about the account (a renewed session may answer otherwise).
 */
export function noteAnswer(uid: number, state: WrappedState, now: number) {
  if (state.unauthorized) return
  if (state.off) {
    rememberWithout(uid, now + OFF_TTL_MS)
  } else if (!showsRow(state, now)) {
    rememberWithout(uid, now + NONE_TTL_MS)
  } else {
    forgetWithout(uid)
  }
}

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
import { api } from '@/lib/api'

import type { Gift } from '../store'

/** pay-bridge: GET says what this account has, POST `/claim` opens it */
export const XMAS_URL = '/pay/xmas'

/** Where the query cache keeps one account's gift */
export const giftKey = (uid: number) => ['xmas', 'gift', uid] as const

/** Reads `{gift: …}`; null for no gift and for anything that is not one */
export function parseGift(body: unknown): Gift | null {
  if (!body || typeof body !== 'object') return null
  const raw = (body as { gift?: unknown }).gift
  if (!raw || typeof raw !== 'object') return null
  const gift = raw as Record<string, unknown>
  if (gift.state !== 'open' && gift.state !== 'claimed') return null
  const amount = Number(gift.amount)
  const days = Number(gift.days)
  if (!(amount > 0) || !(days > 0)) return null
  const expiresAt = Number(gift.expires_at)
  return {
    amount,
    days,
    state: gift.state,
    expiresAt: expiresAt > 0 ? expiresAt : null,
  }
}

/**
 * What the browser remembers per account, so a settled answer is not asked
 * for again on every page: `claimed` for good, `none` for half a day.
 */
const NONE_TTL_MS = 12 * 3600 * 1000
export const memoKey = (uid: number) => `xmas26:gift:${uid}`

export function settled(uid: number, now = Date.now()): boolean {
  try {
    const memo = JSON.parse(window.localStorage.getItem(memoKey(uid)) ?? 'null')
    if (memo?.state === 'claimed') return true
    return memo?.state === 'none' && now - Number(memo.at) < NONE_TTL_MS
  } catch {
    return false
  }
}

function remember(uid: number, state: 'none' | 'claimed') {
  try {
    window.localStorage.setItem(
      memoKey(uid),
      JSON.stringify({ state, at: Date.now() })
    )
  } catch {
    // private mode: ask again next time
  }
}

/** How long a request may hang before it counts as failed */
const TIMEOUT_MS = 15_000

/**
 * This account's gift while it waits to be opened, else null. Rejects when
 * pay-bridge gave no answer of its own (offline, an error, a session that
 * needs a refresh), so the caller asks again later instead of taking that for
 * "no gift". It never signs anyone out and shows no error: the gift is an
 * extra, the page works without it.
 */
export async function loadGift(uid: number): Promise<Gift | null> {
  if (settled(uid)) return null
  const res = await api.get(XMAS_URL, {
    skipErrorHandler: true,
    skipAuthRefresh: true,
    timeout: TIMEOUT_MS,
    validateStatus: () => true,
  })
  const body: unknown = res.data
  if (res.status !== 200 || !body || typeof body !== 'object') {
    throw new Error(`pay-bridge did not answer about the gift (${res.status})`)
  }
  if (!('gift' in body)) throw new Error('not an answer about the gift')
  // claimed in another tab while this request was on its way
  if (settled(uid)) return null
  const gift = parseGift(body)
  if (!gift) {
    // only a plain "no gift" is remembered: a gift this page cannot read is
    // asked for again, it may be a newer pay-bridge than this page
    if (body.gift !== null) throw new Error('not a gift this page can read')
    remember(uid, 'none')
  } else if (gift.state === 'claimed') remember(uid, 'claimed')
  return gift?.state === 'open' ? gift : null
}

export type ClaimResult =
  | { kind: 'claimed'; gift: Gift }
  /** Too late, or not for this account */
  | { kind: 'closed' }
  /** Nothing was settled: the user may try again */
  | { kind: 'failed' }

export async function claimGift(uid: number): Promise<ClaimResult> {
  try {
    const res = await api.post(`${XMAS_URL}/claim`, undefined, {
      skipErrorHandler: true,
      // a hung connection ends as a failed try; trying again finds what was given
      timeout: TIMEOUT_MS,
      // a 401 goes the usual way: refresh the session, then send it again
      validateStatus: (status) => status !== 401,
    })
    const result: unknown = res.data?.result
    if (res.status === 200 && (result === 'claimed' || result === 'already')) {
      const gift = parseGift(res.data)
      if (gift) {
        remember(uid, 'claimed')
        return { kind: 'claimed', gift: { ...gift, state: 'claimed' } }
      }
    }
    if (res.status === 409 && result === 'closed') {
      remember(uid, 'none')
      return { kind: 'closed' }
    }
    return { kind: 'failed' }
  } catch {
    return { kind: 'failed' }
  }
}

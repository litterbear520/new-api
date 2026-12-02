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
import type { ProgressItem } from '../types'

/*
 * Why a picture was not drawn, in the kinds the user is told about,
 * for the chat's pictures and the 图像生成器's alike. A streamed reply
 * (generations) comes as HTTP 200 and says what went wrong in an error
 * event, so its code and words decide as a status would: a timeout there
 * is a timeout. A status that says what went wrong decides before the
 * words: a 429 that says "quota" is a limit of the model, not the user's
 * balance, and a 402 whose body says "rate limit" is the balance.
 */

export type PictureError = NonNullable<ProgressItem['error']>

export type FailureKind =
  /** The image model turned the content down (moderation). */
  | 'refused'
  /** Too many requests, or the model's own quota (429). */
  | 'limited'
  /** The user's balance (402, or the gateway says so). */
  | 'balance'
  /** The account may not use this model (403 "Model not allowed"). */
  | 'denied'
  /** The server failed (5xx other than a gateway's timeout). */
  | 'server'
  /** No answer in time, or the connection dropped. */
  | 'network'
  | 'other'

/** Statuses of an answer that never came: no connection, or a timeout. */
const NO_ANSWER = new Set([0, 408])

/** Codes of a refusal: OpenAI's moderation, as CLIProxyAPI relays it. */
const REFUSED_CODES = new Set([
  'moderation_blocked',
  'content_policy_violation',
])

/**
 * Codes and words of a 429: the per-turn limit ("Codex is at capacity",
 * turn_rate_limit_exceeded), a rate limit, the model's quota.
 */
const LIMIT_CODES = new Set([
  'rate_limit_exceeded',
  'turn_rate_limit_exceeded',
  'insufficient_quota',
])
const LIMIT_WORDS =
  /rate.?limit|too many requests|at capacity|exceeded your current quota/i

/** Words of an answer cut off or never finished in time. */
const NETWORK_WORDS =
  /network|time(d)?[ -]?out|deadline|disconnect|connection|EOF|超时|断开/i

/** What a status says by itself, whatever the body says; null: ask the body. */
function statusKind(e: PictureError): FailureKind | null {
  const s = e.status ?? 0
  if (s === 429) return 'limited'
  if (s === 402) return 'balance'
  // The token has words of its own (failure-text.ts).
  if (s === 401) return 'other'
  // A 403 is the token, the balance (new-api's insufficient_user_quota) or
  // the model; the words tell which (classifyError).
  if (s === 403) {
    if (e.kind === 'auth') return 'other'
    return e.kind === 'balance' ? 'balance' : 'denied'
  }
  if (s === 504 || s === 524) return 'network'
  if (s >= 500 && s < 600) return 'server'
  return null
}

export function failureKind(e: PictureError): FailureKind {
  const byStatus = statusKind(e)
  if (byStatus) return byStatus
  const code = e.code ?? ''
  const words = e.message ?? ''
  if (e.kind === 'moderation' || REFUSED_CODES.has(code)) return 'refused'
  if (LIMIT_CODES.has(code) || LIMIT_WORDS.test(words)) return 'limited'
  if (e.kind === 'balance') return 'balance'
  // The token and an unreadable attachment have words of their own.
  if (e.kind === 'auth' || e.kind === 'unreadable') return 'other'
  // Errors stored before the status was kept have none: not known as network.
  const noAnswer =
    e.kind === 'busy' && e.status != null && NO_ANSWER.has(e.status)
  if (noAnswer || NETWORK_WORDS.test(words)) {
    return 'network'
  }
  return 'other'
}

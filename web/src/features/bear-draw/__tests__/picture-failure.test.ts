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
import type { TFunction } from 'i18next'
import { describe, expect, test } from 'vitest'

import { classifyError } from '@/features/draw/api'

import { failureReason } from '../components/parts/failure-text'
import type { PictureError } from '../lib/picture-failure'

/*
 * A status that says what went wrong decides before the body: a fake or a
 * relay may answer 402, 403 or 500 with a rate limit's body, and the user
 * is told about the balance, the model or the server, not the limit. A 200
 * (a streamed error event) or a status that says little leaves it to the
 * body's code and words.
 */

const t = ((key: string) => key) as unknown as TFunction

/** An error as the page keeps it from an answer (errorOf in pictures.ts). */
function answered(status: number, message: string, code?: string) {
  const error: PictureError = {
    kind: classifyError(status, message, code),
    status,
    message,
    ...(code ? { code } : {}),
  }
  return failureReason(t, { status: 'failed', error })
}

const LIMIT = 'Too many requests'
const LIMIT_CODE = 'rate_limit_exceeded'
const SAYS = {
  limited:
    "Too many requests, or the model's quota is used up; try again later",
  balance: 'Not enough balance for this picture',
  denied: 'This account cannot use this image model; pick another one',
  server: 'The server is busy; this picture was not drawn',
  network: 'Timed out or the connection dropped; this picture was not drawn',
  token: 'The drawing token had expired; try again',
  refused: 'This description did not pass content review',
}

describe('the status decides when the body says otherwise', () => {
  test.each([
    [402, LIMIT, LIMIT_CODE, SAYS.balance],
    [403, LIMIT, LIMIT_CODE, SAYS.denied],
    [500, LIMIT, LIMIT_CODE, SAYS.server],
    [502, 'insufficient balance', undefined, SAYS.server],
    [503, 'request timed out', undefined, SAYS.server],
    [504, LIMIT, LIMIT_CODE, SAYS.network],
    [524, 'insufficient balance', undefined, SAYS.network],
    [429, 'insufficient balance', undefined, SAYS.limited],
    [429, 'connection reset', undefined, SAYS.limited],
    [401, LIMIT, LIMIT_CODE, SAYS.token],
  ])('%i with "%s" says the status’s kind', (status, message, code, says) => {
    expect(answered(status, message, code)).toBe(says)
  })

  test('the fake API’s rate-limit body on 402, 403 and 500: three different reasons', () => {
    const body = 'Too many requests'
    expect([402, 403, 500].map((s) => answered(s, body))).toEqual([
      SAYS.balance,
      SAYS.denied,
      SAYS.server,
    ])
  })
})

describe('a 403 is still told apart by its words', () => {
  test('the token, the balance (new-api) and the model', () => {
    expect(
      answered(
        403,
        'token quota is not enough, token remain quota: $0.01',
        'pre_consume_token_quota_failed'
      )
    ).toBe(SAYS.token)
    expect(answered(403, '该令牌无权访问模型 gpt-image-2')).toBe(SAYS.token)
    expect(
      answered(403, '用户额度不足, 剩余额度: $0.01', 'insufficient_user_quota')
    ).toBe(SAYS.balance)
    expect(answered(403, 'Model not allowed')).toBe(SAYS.denied)
  })
})

describe('no status that says it: the body decides', () => {
  test('a streamed error event (200)', () => {
    expect(answered(200, 'Rate limit reached', LIMIT_CODE)).toBe(SAYS.limited)
    expect(answered(200, 'stream timed out')).toBe(SAYS.network)
    expect(answered(200, 'insufficient balance')).toBe(SAYS.balance)
  })

  test('a 400 refusal and a 400 limit', () => {
    expect(
      answered(400, 'Your request was rejected', 'moderation_blocked')
    ).toBe(SAYS.refused)
    expect(answered(400, 'Rate limit reached', LIMIT_CODE)).toBe(SAYS.limited)
  })

  test('no connection (0): network', () => {
    expect(answered(0, 'Failed to fetch')).toBe(SAYS.network)
  })
})

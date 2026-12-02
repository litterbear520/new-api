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

import type { NoteLine } from '../../lib/canvas/types'
import { imageModelName } from '../../lib/image-model'
import { failureKind } from '../../lib/picture-failure'
import type { ProgressItem } from '../../types'

/**
 * Why a picture was not drawn: one of the kinds of picture-failure.ts,
 * the token or an unreadable attachment. Null for a picture that was
 * stopped.
 */
export function failureReason(
  t: TFunction,
  it: Pick<ProgressItem, 'status' | 'error'>
): string | null {
  if (it.status === 'stopped') return null
  if (it.status === 'lost') {
    return t('The page closed before this picture finished')
  }
  const error = it.error ?? { kind: 'other' as const }
  switch (failureKind(error)) {
    case 'refused':
      return t('This description did not pass content review')
    case 'limited':
      return t(
        "Too many requests, or the model's quota is used up; try again later"
      )
    case 'balance':
      return t('Not enough balance for this picture')
    case 'denied':
      return t('This account cannot use this image model; pick another one')
    case 'network':
      return t(
        'Timed out or the connection dropped; this picture was not drawn'
      )
    case 'server':
      return t('The server is busy; this picture was not drawn')
    default:
      break
  }
  switch (error.kind) {
    case 'auth':
      // Turned down by the API (it has a status): the token was fetched
      // again for the next try, and this picture is not sent twice.
      return error.status
        ? t('The drawing token had expired; try again')
        : t('The drawing token is unavailable')
    case 'unreadable':
      return t('A picture you attached can no longer be read')
    case 'busy':
      return t('The server is busy; this picture was not drawn')
    default:
      return t('This picture was not drawn')
  }
}

/** The console's usage log, where a charge can be checked. */
export const USAGE_LOGS = '/usage-logs'

/** The marker standing for the usage log's link while the words are split. */
const LINK = '\u0000'

/**
 * Whether it cost anything, after the model's name: nothing when the
 * request never left or the API answered with an error; one sent with no
 * answer read (lost with a closed page, a dropped connection) may have
 * cost, and the usage log, a link, says.
 */
function chargeLine(t: TFunction, name: string, maybe: boolean): NoteLine {
  if (!maybe) return `${name} · ${t('Not charged')}`
  const words = t('May have been charged; see the usage log', { log: LINK })
  // A translation without the link's place says it in words only.
  if (!words.includes(LINK)) return `${name} · ${words}`
  const [before, after] = words.split(LINK)
  return {
    before: `${name} · ${before}`,
    link: t('Usage logs'),
    href: USAGE_LOGS,
    after,
  }
}

/** A line as plain words, for places that cannot hold a link. */
export const noteText = (line: NoteLine): string =>
  typeof line === 'string' ? line : line.before + line.link + line.after

/**
 * The lines under a picture that was not drawn, the same on the chat's
 * tile, the canvas's failed card, the 图像生成器 and its toast: why, then
 * the model and what was charged.
 */
export function failureLines(
  t: TFunction,
  it: Pick<ProgressItem, 'status' | 'error' | 'model'>
): NoteLine[] {
  const reason = failureReason(t, it)
  const maybe = it.status === 'lost' || it.error?.reach === 'unanswered'
  const cost = chargeLine(t, imageModelName(it.model), maybe)
  return reason ? [reason, cost] : [cost]
}

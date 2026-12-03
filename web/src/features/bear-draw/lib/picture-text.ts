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
import { t } from 'i18next'

import { costOfUsage } from '@/features/bear-chat/lib/cost'
import { classifyError, errorTitle } from '@/features/bear-chat/lib/errors'
import { ChatRequestError } from '@/features/bear-chat/lib/stream'
import { blobToDataUrl } from '@/features/draw/lib/images'

import { TAKES_EFFORT } from '../constants'
import type { ImageItem } from '../types'
import { plannerModel } from './agent/run'
import { streamStep } from './agent/stream'
import type { ReadTextResult } from './canvas/types'
import { pictureBlob } from './export'
import { picturesEnv } from './pictures'
import { edit } from './project-edit'
import { parseTextLines, READ_LIMITS, READ_PROMPT } from './text-edit'

/*
 * 改文字's reading (M-10, M-13), loaded when its panel opens. The browser
 * has nothing that reads words in a picture (the replica uses macOS
 * Vision), so the planner model reads them (用户, 12-02): the model that
 * plans now, through the same request and session as planning, once, at
 * the lowest thinking effort. What it costs is the project's, as planning
 * is. Its reply is untrusted text (text-edit.ts parseTextLines).
 */

/** The planner model reads the lines in the picture as it looks. */
export async function readPictureText(
  projectId: string,
  it: ImageItem,
  signal: AbortSignal
): Promise<ReadTextResult> {
  const png = await pictureBlob(it, READ_LIMITS).catch(() => null)
  if (signal.aborted) return { status: 'cancelled' }
  if (!png) {
    return { status: 'failed', lines: [t('This picture cannot be read')] }
  }
  const model = plannerModel()
  let reply: Awaited<ReturnType<typeof streamStep>>
  try {
    const url = await blobToDataUrl(png)
    reply = await streamStep(
      {
        model,
        ...(TAKES_EFFORT.test(model) ? { reasoning_effort: 'low' } : {}),
        stream: true,
        stream_options: { include_usage: true },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: READ_PROMPT },
              { type: 'image_url', image_url: { url } },
            ],
          },
        ],
        temperature: 0,
      },
      { signal, onEvent: () => {} }
    )
  } catch (error) {
    if (signal.aborted) return { status: 'cancelled' }
    const err =
      error instanceof ChatRequestError
        ? error
        : new ChatRequestError(
            error instanceof Error ? error.message : 'Request failed',
            { early: true }
          )
    const view = classifyError({
      message: err.message,
      code: err.code,
      status: err.status,
    })
    return { status: 'failed', lines: [errorTitle(view, model, t)] }
  }
  const env = picturesEnv()
  if (reply.usage && env) {
    const usd = costOfUsage(env.prices.get(model), reply.usage, env.groupRatio)
    if (usd) edit(projectId, (p) => ({ ...p, cost: p.cost + usd }))
  }
  const lines = parseTextLines(reply.text)
  if (!lines) {
    return {
      status: 'failed',
      lines: [t('Could not read the text this time; try again')],
    }
  }
  return { status: 'done', lines, png }
}

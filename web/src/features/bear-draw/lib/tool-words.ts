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

import type {
  HomeToolId,
  ImageToolId,
  PromptToolId,
} from './canvas/image-tools'

/*
 * The picture tools' names and the sentences of those that fill the
 * chat's box, for the canvas (components/canvas/canvas-labels.ts) and the
 * home page's tools, which load no canvas code. Each sentence is in the
 * language files once.
 */

export function toolNames(t: TFunction): Record<ImageToolId, string> {
  return {
    upscale: t('Make sharper'),
    removeBg: t('Remove background'),
    splitLayers: t('Split into layers'),
    expand: t('Expand and change ratio'),
    erase: t('Smart erase'),
    crop: t('Crop'),
    adjust: t('Adjust colors'),
    angles: t('Multiple angles'),
    vectorize: t('Vectorize'),
    editText: t('Change text in picture'),
    transform: t('Flip and rotate'),
    moveObject: t('Move an element'),
    mockup: t('Real-object mockup'),
  }
}

export function toolPrompts(t: TFunction): Record<PromptToolId, string> {
  return {
    upscale: t(
      'Make this picture sharper; keep the composition, text and subject as they are.'
    ),
    removeBg: t(
      'Remove the background of this picture; keep only the subject, with the details of its edges, on a transparent background.'
    ),
    expand: t(
      'Expand this picture to a new ratio; keep the subject and let the background go on naturally. New ratio:'
    ),
    erase: t(
      'Remove these things from the picture and fill in the background to match what is around them. To remove:'
    ),
    angles: t(
      'Keep the subject’s design, colors and details, and show it from another angle. New angle:'
    ),
    moveObject: t(
      'Move this thing in the picture to a new place; keep the rest as it is and fill in the background where it was. What to move, and where:'
    ),
    mockup: t(
      'Put this design on a real object; keep the details of the pattern, and match the object’s perspective, material and light. The object:'
    ),
  }
}

export const homeToolName = (t: TFunction, tool: HomeToolId): string =>
  tool === 'quick' ? t('Quick edit') : toolNames(t)[tool]

/** The home page's tool cards (H-29), first in its row. */
export const HOME_TOOLS = [
  'removeBg',
  'upscale',
  'mockup',
] as const satisfies readonly HomeToolId[]

/**
 * 更多 on the home page (H-32): the replica's list without GIF, with the
 * bear's 快捷编辑, in two groups: the tools that change the picture on the
 * canvas, then the ones that send it to the bear to redraw. 拆分图层 needs
 * a wide card, so not on touch screens.
 */
const MORE_TOOLS: readonly (readonly HomeToolId[])[] = [
  [
    'crop',
    'adjust',
    'transform',
    'vectorize',
    'editText',
    'splitLayers',
    'quick',
  ],
  ['erase', 'expand', 'angles', 'moveObject'],
]

export const moreTools = (
  touch: boolean
): readonly (readonly HomeToolId[])[] =>
  touch
    ? MORE_TOOLS.map((group) => group.filter((id) => id !== 'splitLayers'))
    : MORE_TOOLS

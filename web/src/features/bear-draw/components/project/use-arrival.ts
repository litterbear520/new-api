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
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { type HomeToolId, useBearDrawStore } from '@/stores/bear-draw-store'

import { isPromptTool } from '../../lib/canvas/image-tools'
import { toolPrompts } from '../../lib/tool-words'

export type ArrivalActions = {
  /** 接着改: the picture, and a tool's sentence, into the chat's box. */
  onEdit: (nodeIds: string[], text?: string) => void
  /** Opens the canvas (it may mount only now). */
  openCanvas: () => void
  /** Opens the tool once the canvas and the picture are there. */
  openTool: (nodeId: string, tool: HomeToolId, refused: () => void) => void
}

/**
 * A home tool's project (startProject with a tool): once this project
 * shows and its card is measured (`ready`; a width of 0 cannot tell a
 * narrow card), the tool opens on its picture and the arrival is cleared,
 * so a reload or a second visit opens nothing. The tools that fill the
 * chat's box are 接着改 with their sentence, the chat only (H-31); the
 * others open the canvas with the tool on the picture (H-30).
 */
export function useArrival(
  projectId: string,
  ready: boolean,
  actions: ArrivalActions
): void {
  const { t } = useTranslation()
  const { onEdit, openCanvas, openTool } = actions
  useEffect(() => {
    if (!ready) return
    // After the page's first frame: its parts are in place, and opening
    // the chat or the canvas is not a change made while React commits.
    const id = requestAnimationFrame(() => {
      const s = useBearDrawStore.getState()
      const arrival = s.arrival
      if (arrival?.projectId !== projectId) return
      s.setArrival(null)
      const { nodeId, tool } = arrival
      if (tool !== 'quick' && isPromptTool(tool)) {
        onEdit([nodeId], toolPrompts(t)[tool])
        return
      }
      openCanvas()
      openTool(nodeId, tool, () => toast(t('This tool needs a computer')))
    })
    return () => cancelAnimationFrame(id)
  }, [projectId, ready, onEdit, openCanvas, openTool, t])
}

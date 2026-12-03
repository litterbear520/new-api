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
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { isQuotaError } from '@/features/draw/lib/storage'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { adoptFiles, picturesOf, placeAt } from '../../lib/assets/start'
import type { LibraryFile } from '../../lib/assets/types'
import type { CanvasApi, SceneEdit } from '../../lib/canvas/types'
import { waitingWidth } from '../../lib/image-generator'
import { MAX_ITEMS } from '../../lib/scene/layout'
import { AssetPicker } from './asset-picker'

/*
 * 我的素材 on the canvas's tool bar (C-55, L-19): files of 我的素材 copied
 * into the project and put in the middle of the view, side by side, the
 * way 直接画一张 puts its picture; one step of 撤销, selected. The canvas
 * loads this with the picker the first time the button is pressed.
 */

export type CanvasAssetsProps = {
  projectId: string
  cv: CanvasApi
  /**
   * The user's edit as one step of 撤销; false when the canvas shows
   * another project by now (useCanvasView's commitTo).
   */
  onCommit: (edit: SceneEdit, select?: readonly string[]) => boolean
  onClose: () => void
}

export default function CanvasAssets(props: CanvasAssetsProps) {
  const { t } = useTranslation()
  const { projectId, cv } = props

  const place = async (files: LibraryFile[]) => {
    const uid = useBearDrawStore.getState().uid
    const now = findProject(projectId)
    if (uid == null || !now || !files.length) return
    const room = MAX_ITEMS - now.scene.items.length
    if (files.length > room) cv.toast(t('At most 1,000 objects'), 2600)
    if (room <= 0) return
    let adopted
    try {
      adopted = await adoptFiles(uid, files.slice(0, room), projectId)
    } catch (error) {
      toast.error(
        isQuotaError(error)
          ? t('Not saved: browser storage is full')
          : t('The pictures could not be put on the canvas')
      )
      return
    }
    if (adopted.length < Math.min(files.length, room)) {
      toast.error(t('Some pictures are no longer in this browser'))
    }
    if (!adopted.length) return
    const pictures = picturesOf(adopted)
    const at = cv.viewCenter()
    const width = waitingWidth(cv.el.clientWidth, cv.getCamera().s)
    const ids = pictures.map((p) => p.id)
    // Another project shown by now: the copies are left to the sweep.
    if (props.onCommit((s) => placeAt(s, pictures, at, width), ids)) {
      cv.select(ids)
    }
  }

  return (
    <AssetPicker
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      use='canvas'
      onPick={(files) => void place(files)}
    />
  )
}

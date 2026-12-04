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
import { Minus, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'

/** How far a picture can be zoomed, step by step. */
const ZOOMS = [1, 1.5, 2, 3, 4]

/**
 * 放大查看 (H-22, S-15): one picture over everything, zoomed in and out
 * with the buttons; Esc, × or a click beside the picture closes it.
 */
export function Lightbox(props: {
  /** The picture shown; null when closed. */
  src: string | null
  alt: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [zoom, setZoom] = useState(0)
  const [shown, setShown] = useState(props.src)
  // a new picture starts fitted to the screen
  if (props.src && props.src !== shown) {
    setShown(props.src)
    setZoom(0)
  }
  const scale = ZOOMS[zoom]
  return (
    <Dialog
      open={props.src != null}
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <DialogContent className='bd-lb' showCloseButton={false}>
        <DialogTitle className='sr-only'>{props.alt}</DialogTitle>
        <div
          className='bd-lb-view'
          data-zoomed={scale > 1 ? '' : undefined}
          onClick={(e) => {
            if (e.target === e.currentTarget) props.onClose()
          }}
        >
          {shown && (
            <img
              src={shown}
              alt={props.alt}
              style={scale > 1 ? { width: `${scale * 100}%` } : undefined}
            />
          )}
        </div>
        <div className='bd-lb-bar'>
          <button
            type='button'
            aria-label={t('Zoom out')}
            disabled={zoom === 0}
            onClick={() => setZoom((z) => Math.max(0, z - 1))}
          >
            <Minus aria-hidden='true' />
          </button>
          <output aria-live='polite'>{Math.round(scale * 100)}%</output>
          <button
            type='button'
            aria-label={t('Zoom in')}
            disabled={zoom === ZOOMS.length - 1}
            onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))}
          >
            <Plus aria-hidden='true' />
          </button>
          <DialogClose
            render={<button type='button' aria-label={t('Close')} />}
          >
            <X aria-hidden='true' />
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default Lightbox

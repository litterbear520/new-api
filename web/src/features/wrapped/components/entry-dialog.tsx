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
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { Link } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { GlassButton } from '@/components/liquid-glass/glass-button'
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'

import cover from '../night/assets/cover-mini.webp'
import { pageFontReady } from '../page-font'
import { PRIMARY } from './tint'

/**
 * Where the focus goes once the dialog closes. It opened by itself, with no
 * button behind it: the focus goes back where it was, or to the sidebar's
 * 2026 年度回顾 row when that was nowhere (the page itself).
 */
function backTo(was: Element | null | undefined): HTMLElement | true {
  if (was instanceof HTMLElement && was.isConnected && was !== document.body) {
    return was
  }
  return document.querySelector<HTMLElement>('[data-wrapped-row]') ?? true
}

/** 2026 年度回顾: 小熊夜车's sealed pack, and 拆开卡包 into the page */
export function EntryDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Where the focus was when it opened by itself: it goes back there */
  returnFocus?: Element | null
}) {
  const { t } = useTranslation()
  const popup = useRef<HTMLDivElement>(null)
  const close = () => props.onOpenChange(false)
  // The dialog opens by itself with the focus on 撕开; its ring waits for
  // the first key, so a mouse or a finger never sees it.
  const [keys, setKeys] = useState(false)
  // the dialog's Latin type, the same file /wrapped then reuses
  useEffect(() => {
    if (props.open) void pageFontReady()
  }, [props.open])
  useEffect(() => {
    if (!props.open || keys) return
    const pressed = () => setKeys(true)
    window.addEventListener('keydown', pressed, { capture: true })
    return () =>
      window.removeEventListener('keydown', pressed, { capture: true })
  }, [props.open, keys])
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPortal>
        <DialogOverlay className='bg-[rgb(8_7_6/.72)] duration-200' />
        <DialogPrimitive.Popup
          ref={popup}
          data-keys={keys ? '' : undefined}
          initialFocus={() =>
            popup.current?.querySelector<HTMLElement>('[data-main]') ?? true
          }
          finalFocus={() => backTo(props.returnFocus)}
          className='wd-card dark data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 fixed top-[var(--dialog-viewport-center,50dvh)] left-1/2 z-50 -translate-x-1/2 -translate-y-1/2 duration-200 outline-none'
        >
          <DialogPrimitive.Close className='wd-close' aria-label={t('Close')}>
            <X aria-hidden='true' />
          </DialogPrimitive.Close>
          {/* the pack's sleeve as /wrapped draws it, without the account's name */}
          <img
            className='wd-pack'
            src={cover}
            width={150}
            height={225}
            alt=''
            decoding='async'
          />
          <div className='wd-words'>
            <DialogTitle className='wd-title'>
              {t('2026 Year in Review')}
            </DialogTitle>
            <DialogDescription className='wd-line'>
              {t('Bear Night Train · 2026 cards')}
              <br />
              {t('Six tickets')}
            </DialogDescription>
            <GlassButton
              asChild
              material='tinted'
              size='lg'
              className={`wd-main ${PRIMARY}`}
            >
              <Link to='/wrapped' data-main='' onClick={close}>
                {t('Open the pack')}
              </Link>
            </GlassButton>
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  )
}

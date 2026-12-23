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
import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'
import { walletKeys } from '@/features/bear-wallet/constants'
import { monthDay } from '@/features/bear-wallet/lib/format'
import { toIntlLocale } from '@/i18n/languages'

import { nudgeGift, setGift, showGift, type Gift } from '../store'
import { claimGift, giftKey } from './api'
import { Scene } from './scene'

/** idle → opening → open; a failed try returns to idle with `failed` set */
type Phase = 'idle' | 'opening' | 'open' | 'closed'

/** The box shakes at least this long, however fast pay-bridge answers */
const SHAKE_MS = 900

const wait = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms))

export function GiftDialog(props: { gift: Gift; uid: number; open: boolean }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const [phase, setPhase] = useState<Phase>(
    props.gift.state === 'claimed' ? 'open' : 'idle'
  )
  const [failed, setFailed] = useState(false)
  const mainRef = useRef<HTMLButtonElement>(null)
  const { gift } = props

  const open = async () => {
    setFailed(false)
    setPhase('opening')
    const [result] = await Promise.all([claimGift(props.uid), wait(SHAKE_MS)])
    if (result.kind === 'claimed') {
      setGift(result.gift)
      // an answer still on its way from before the claim must not undo this
      void queryClient.cancelQueries({ queryKey: giftKey(props.uid) })
      queryClient.setQueryData(giftKey(props.uid), result.gift)
      setPhase('open')
      // the credit shows in the wallet and wherever the balance is read
      void queryClient.invalidateQueries({ queryKey: walletKeys.all })
    } else if (result.kind === 'closed') {
      setPhase('closed')
    } else {
      setFailed(true)
      setPhase('idle')
    }
  }

  const close = () => {
    showGift(false)
    // gone for good: nothing is left for the bar's button to open
    if (phase === 'closed') setGift(null)
    // still unopened: the bar's button moves once, to show where it waits
    else if (phase !== 'open') nudgeGift()
  }

  let title = t('Merry Christmas')
  let line = t('Little Bear left you a gift')
  if (phase === 'open') {
    title = t('${{amount}} is in your wallet', { amount: gift.amount })
    line = gift.expiresAt
      ? t('It sits in your credit with an expiry date until {{date}}', {
          date: monthDay(gift.expiresAt, locale),
        })
      : t('It sits in your credit with an expiry date')
  } else if (phase === 'closed') {
    line = t('This gift cannot be opened now')
  } else if (failed) {
    line = t('The gift did not open. Try again')
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => (next ? showGift(true) : close())}
    >
      <DialogPortal>
        <DialogOverlay className='bg-[rgb(4_6_12/.62)] duration-200' />
        <DialogPrimitive.Popup
          data-state={phase === 'closed' ? 'idle' : phase}
          initialFocus={mainRef}
          className='xm-card data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 fixed top-[var(--dialog-viewport-center,50dvh)] left-1/2 z-50 -translate-x-1/2 -translate-y-1/2 duration-200 outline-none'
        >
          <DialogPrimitive.Close className='xm-close' aria-label={t('Close')}>
            <X aria-hidden='true' />
          </DialogPrimitive.Close>
          <Scene amount={`$${gift.amount}`} />
          <div className='xm-words'>
            <DialogTitle className='xm-title'>{title}</DialogTitle>
            <DialogDescription
              className='xm-line'
              aria-live='polite'
              data-tone={failed && phase === 'idle' ? 'warn' : undefined}
            >
              {line}
            </DialogDescription>
            <div className='xm-actions'>
              {phase === 'open' && (
                <>
                  <Link
                    to='/wallet'
                    className='xm-btn xm-btn-main'
                    onClick={close}
                  >
                    {t('See the wallet')}
                  </Link>
                  <button
                    type='button'
                    className='xm-btn xm-btn-quiet'
                    onClick={close}
                  >
                    {t('Got it')}
                  </button>
                </>
              )}
              {phase === 'closed' && (
                <button
                  type='button'
                  className='xm-btn xm-btn-quiet'
                  onClick={close}
                >
                  {t('Got it')}
                </button>
              )}
              {(phase === 'idle' || phase === 'opening') && (
                <button
                  ref={mainRef}
                  type='button'
                  className='xm-btn xm-btn-main'
                  disabled={phase === 'opening'}
                  onClick={() => void open()}
                >
                  {phase === 'opening'
                    ? t('Opening the gift')
                    : t('Open the gift')}
                </button>
              )}
            </div>
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  )
}

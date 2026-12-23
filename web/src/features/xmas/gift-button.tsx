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

import { Button } from '@/components/ui/button'

import { GiftMark } from './santa-hat'
import { showGift, useXmasStore } from './store'

/** In the bar while this account's 圣诞礼物 waits to be opened */
export function GiftButton() {
  const { t } = useTranslation()
  const waiting = useXmasStore((s) => s.gift?.state === 'open')
  const nudges = useXmasStore((s) => s.nudges)
  if (!waiting) return null
  return (
    <Button
      // remounted on each nudge, so the stylesheet's one-shot motion replays
      key={nudges}
      data-xm-nudge={nudges > 0 ? '' : undefined}
      variant='ghost'
      size='icon'
      className='h-9 w-9'
      onClick={() => showGift(true)}
    >
      <GiftMark className='size-[1.15rem]' />
      <span className='sr-only'>{t('Christmas gift')}</span>
    </Button>
  )
}

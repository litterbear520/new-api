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
import { useEffect, useRef } from 'react'

import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass/glass-button-group'

import { ALBUM, CLAIMED, REWARD } from './tint'

/**
 * The album's bar, one toolbar floating over the album: the reward stands
 * apart in its own colour, 保存图片 and 再拆一次 share a body of glass.
 * The glass is tinted, not clear: the cards' foil scrolls behind it.
 */
export function AlbumBar(props: {
  reward: boolean
  claimed: boolean
  saving: boolean
  rewardOpen: boolean
  onReward: () => void
  onSave: () => void
  onAgain: () => void
}) {
  const bar = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(props.rewardOpen)
  // the bar comes in after 收下, which took the focus with it
  useEffect(() => {
    if (document.activeElement !== document.body) return
    bar.current
      ?.querySelector<HTMLElement>('button')
      ?.focus({ preventScroll: true })
  }, [])
  // back from the reward: the focus returns to the button that opened it
  useEffect(() => {
    if (wasOpen.current && !props.rewardOpen) {
      bar.current
        ?.querySelector<HTMLElement>('[data-reward]')
        ?.focus({ preventScroll: true })
    }
    wasOpen.current = props.rewardOpen
  }, [props.rewardOpen])

  return (
    <div ref={bar}>
      <GlassButtonGroup aria-label='卡册操作' size='lg'>
        {props.reward && (
          <GlassButtonGroup className={props.claimed ? CLAIMED : REWARD}>
            <GlassButtonGroupItem
              data-reward=''
              className='font-semibold'
              onClick={props.onReward}
            >
              {props.claimed ? '查看奖励' : '领取年度奖励'}
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        )}
        <GlassButtonGroup className={ALBUM}>
          <GlassButtonGroupItem
            className='font-semibold'
            disabled={props.saving}
            onClick={props.onSave}
          >
            保存图片
          </GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <GlassButtonGroupItem
            className='font-semibold'
            onClick={props.onAgain}
          >
            再拆一次
          </GlassButtonGroupItem>
        </GlassButtonGroup>
      </GlassButtonGroup>
    </div>
  )
}

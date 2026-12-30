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
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { GlassToaster } from '@/components/liquid-glass/glass-toast'

import { claimEnd, type WrappedState } from '../api'
import { nightTickets } from '../night/load'
import { nightReport } from '../night/report'
import { mountNight, type NightScene as Scene } from '../night/ride.js'
import { useRewardHistory } from './reward-history'
import { RewardOverlay } from './reward-overlay'

import '../night/night.css'

/**
 * 小熊夜车, the year's six tickets: night/ride.js builds and runs the page,
 * React adds the reward's overlay over it. The page is drawn once from the
 * first report; later answers only move the reward's round.
 */
export function NightScene(props: {
  uid: number
  state: WrappedState
  /** When the client got this report (ms): the clock its last hours read */
  fetchedAt: number
}) {
  const root = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | null>(null)
  const navigate = useNavigate()
  const [rewardOpen, openReward, closeReward] = useRewardHistory()
  const opening = useRef(openReward)
  opening.current = openReward
  const [first] = useState(() => ({
    report: props.state.report,
    at: props.fetchedAt || Date.now(),
  }))
  const { report } = first
  const { uid } = props

  useLayoutEffect(() => {
    if (!root.current || !report) return
    const mounted = mountNight(root.current, {
      report: nightReport(report, first.at),
      tickets: nightTickets(),
      key: `wrapped-night-2026-${uid}`,
      onHome: (event) => {
        // a plain click stays in the app; a modified one opens a tab
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) {
          return
        }
        event.preventDefault()
        void navigate({ to: '/dashboard' })
      },
      onReward: () => opening.current(),
    })
    scene.current = mounted
    return () => {
      mounted.destroy()
      scene.current = null
    }
  }, [report, first.at, uid, navigate])

  const round = props.state.round
  const picked = !!round?.picked
  const canClaim =
    picked || (props.state.open && Date.now() < claimEnd(props.state))
  useEffect(() => {
    scene.current?.setReward({
      show: canClaim,
      label: picked ? '查看奖励' : '领取年度奖励',
    })
  }, [canClaim, picked])

  // the reward takes the screen: a save sheet open under it (browser Forward)
  // closes, and Escape, when nothing in the reward took it, closes the reward
  useEffect(() => {
    if (!rewardOpen) return
    root.current?.querySelector<HTMLDialogElement>('dialog[open]')?.close()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeReward()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [rewardOpen, closeReward])

  // back from the reward: the focus returns to the button that opened it
  const wasOpen = useRef(rewardOpen)
  useEffect(() => {
    if (wasOpen.current && !rewardOpen) {
      root.current
        ?.querySelector<HTMLElement>('#nr-reward')
        ?.focus({ preventScroll: true })
    }
    wasOpen.current = rewardOpen
  }, [rewardOpen])

  if (!report) return null
  return (
    <>
      <div ref={root} className='nr' lang='zh-CN' inert={rewardOpen} />
      <RewardOverlay
        uid={props.uid}
        state={props.state}
        open={rewardOpen}
        onClose={closeReward}
      />
      <GlassToaster side='top' align='center' />
    </>
  )
}

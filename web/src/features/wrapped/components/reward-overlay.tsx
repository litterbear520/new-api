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
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'

import { GlassButton } from '@/components/liquid-glass/glass-button'
import { walletKeys } from '@/features/bear-wallet/constants'

import {
  claimEnd,
  drawRound,
  loadWrapped,
  Refused,
  wrappedKey,
  type WrappedRound,
  type WrappedState,
} from '../api'
import { BrandMark } from './brand'
import { RewardScene } from './reward-scene'
import { PRIMARY, QUIET } from './tint'

import '../scene/reward.css'

/** How long the overlay fades; after it the hidden side stops rendering */
const FADE_MS = 320

/** What of a round the wallet shows: a change means its balance moved or will */
const payKey = (r: WrappedRound | null | undefined) =>
  r
    ? JSON.stringify([
        r.picked,
        r.paid,
        r.later,
        r.hedge,
        r.egg?.payout,
        r.tree?.paid_usd,
        r.shop?.rebate,
      ])
    : ''

/**
 * 年度奖励 over the album: a modal layer of the page (the album behind it is
 * inert). The round is drawn on pay-bridge the first time it opens; the
 * scene then stays mounted, as the prototype's frame did, and sleeps
 * (content-visibility: hidden) while the overlay is closed. The round it
 * shows is the shared cache's: every step's answer is stored there, and
 * reopening reads the state again (dropped if a step lands meanwhile, as the
 * step's answer is newer).
 */
export function RewardOverlay(props: {
  uid: number
  state: WrappedState
  open: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const box = useRef<HTMLDivElement>(null)
  const openRef = useRef(props.open)
  const round = props.state.round
  const [failed, setFailed] = useState<'closed' | 'error' | null>(null)
  const [asleep, setAsleep] = useState(!props.open)
  const drawing = useRef(false)
  // counts the steps stored, so a read sent before one lands is dropped
  const steps = useRef(0)
  const wasOpen = useRef(props.open)

  /** A state into the shared cache; the wallet is read again when a payout moved */
  const store = useCallback(
    (next: WrappedState) => {
      const key = wrappedKey(props.uid)
      const prev = queryClient.getQueryData<WrappedState>(key)
      queryClient.setQueryData<WrappedState>(key, next)
      if (payKey(prev?.round) !== payKey(next.round)) {
        void queryClient.invalidateQueries({ queryKey: walletKeys.all })
      }
    },
    [queryClient, props.uid]
  )

  /** What pay-bridge stored for a step */
  const keep = useCallback(
    (next: WrappedRound, open?: boolean) => {
      steps.current++
      const prev = queryClient.getQueryData<WrappedState>(wrappedKey(props.uid))
      if (prev) store({ ...prev, round: next, open: open ?? prev.open })
      return next
    },
    [queryClient, props.uid, store]
  )

  /** The state read again; one that is no longer this page's is not stored */
  const reread = useCallback(async () => {
    const next = await loadWrapped()
    if (next.eligible && next.report) store(next)
    return { round: next.round, open: next.open }
  }, [store])

  const refetch = useCallback(() => {
    const at = steps.current
    const run = async () => {
      try {
        const next = await loadWrapped()
        if (steps.current === at && next.eligible && next.report) store(next)
      } catch {
        // what shows stays; the next reopening reads it again
      }
    }
    void run()
  }, [store])

  const draw = useCallback(() => {
    if (drawing.current) return
    drawing.current = true
    setFailed(null)
    const run = async () => {
      try {
        keep(await drawRound())
      } catch (e) {
        setFailed(
          e instanceof Refused && e.result === 'closed' ? 'closed' : 'error'
        )
      } finally {
        drawing.current = false
      }
    }
    void run()
  }, [keep])

  useEffect(() => {
    openRef.current = props.open
    if (props.open && !round) draw()
  }, [props.open, round, draw])

  // opened again: what is shown may have changed elsewhere meanwhile
  useEffect(() => {
    const reopened = props.open && !wasOpen.current
    wasOpen.current = props.open
    if (reopened && round) refetch()
  }, [props.open, round, refetch])
  useEffect(() => {
    if (props.open) {
      setAsleep(false)
      // the scene measured nothing while it slept: let it lay out again
      const id = requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'))
        box.current?.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(id)
    }
    const id = window.setTimeout(() => setAsleep(true), FADE_MS)
    return () => window.clearTimeout(id)
  }, [props.open])

  const active = useCallback(() => openRef.current, [])

  return (
    <div
      ref={box}
      className={`wo${props.open ? ' on' : ''}${asleep ? ' asleep' : ''}`}
      lang='zh-CN'
      role='dialog'
      aria-modal='true'
      aria-label='年度奖励'
      tabIndex={-1}
      inert={!props.open}
    >
      <div className='wo-bar'>
        <div className='wo-brand'>
          <BrandMark />
          小熊API · 2026
        </div>
        <GlassButton
          material='tinted'
          size='md'
          className={QUIET}
          onClick={props.onClose}
        >
          关闭
        </GlassButton>
      </div>
      <div className='wo-body'>
        {round && (
          <RewardScene
            uid={props.uid}
            round={round}
            open={props.state.open}
            endsAt={claimEnd(props.state) / 1000}
            terms={props.state.hedge_terms}
            active={active}
            keep={keep}
            reread={reread}
            refetch={refetch}
            onClose={props.onClose}
          />
        )}
        {!round && failed === 'closed' && (
          <div className='wo-fail' role='alert'>
            <p>年度奖励已截止</p>
          </div>
        )}
        {!round && failed === 'error' && (
          <div className='wo-fail' role='alert'>
            <p>奖励暂时打不开</p>
            <GlassButton
              material='tinted'
              size='lg'
              className={PRIMARY}
              onClick={draw}
            >
              重试
            </GlassButton>
          </div>
        )}
      </div>
    </div>
  )
}

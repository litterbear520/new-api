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
import { Link } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { GlassActionButton } from '@/components/liquid-glass/glass-action-button'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { GlassSlideToConfirm } from '@/components/liquid-glass/glass-slide-to-confirm'
import { toast } from '@/components/liquid-glass/glass-toast'

import {
  isAugment,
  loadWrapped,
  openShop,
  pickAugment,
  refreshRound,
  type HedgeTerms,
  type Outcome,
  type WrappedRound,
} from '../api'
import {
  mountReward,
  REFRESH_ICON,
  setHedgeTerms,
  type RewardScene as Scene,
  type RewardUi,
} from '../scene/reward.js'
import { PRIMARY, QUIET } from './tint'

const FIRST_UI: RewardUi = {
  phase: 'offer',
  busy: true,
  closed: false,
  refreshesLeft: 0,
  canRefresh: false,
  canPick: false,
}

interface Slots {
  wallet: Element | null
  shop: Element | null
}

/** How long after the slide is let go its offer stays bound, for the thumb to land */
const RELEASE_MS = 1500

/**
 * The 年度奖励's scene (scene/reward.js) and the controls React owns: the
 * dock, and the two buttons inside the result panel (去充值, 开店), put into
 * the empty slots the scene leaves there. Every step the glass shows is the
 * request itself: the slide waits for the pick, 收下 for the stored round.
 * The scene is mounted once; a round that changes in the cache afterwards
 * (read again on reopening, or stored by a step) is handed to it to show.
 */
export function RewardScene(props: {
  uid: number
  round: WrappedRound
  /** Draw, refresh and pick are open on pay-bridge now */
  open: boolean
  /** Unix seconds: the claim window's end */
  endsAt: number
  /** 对冲基金's numbers from pay-bridge; null keeps the scene's own */
  terms: HedgeTerms | null
  active: () => boolean
  /** Stores a step's answer in the shared cache */
  keep: (round: WrappedRound, open?: boolean) => WrappedRound
  /** Reads the state again and stores it */
  reread: () => Promise<{ round: WrappedRound | null; open: boolean }>
  /** The same, dropped when a step lands meanwhile */
  refetch: () => void
  onClose: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const dock = useRef<HTMLElement>(null)
  const scene = useRef<Scene | null>(null)
  const [ui, setUi] = useState<RewardUi>(FIRST_UI)
  const [slots, setSlots] = useState<Slots>({ wallet: null, shop: null })
  const [shopBusy, setShopBusy] = useState(false)
  // mounted with the round it opened with; later ones go in by update()
  const [first] = useState(() => ({
    round: props.round,
    open: props.open,
    endsAt: props.endsAt,
  }))
  const opts = useRef(props)
  opts.current = props
  const release = useRef(0)
  // The dock button the scene asked to focus: it may not be rendered or
  // enabled yet when the scene asks, so every render tries again until it is.
  const wantFocus = useRef<string | null>(null)
  const focusWanted = () => {
    const el = dock.current?.querySelector<HTMLButtonElement>(
      `[data-step="${wantFocus.current}"]`
    )
    if (!wantFocus.current || !el || el.disabled) return
    wantFocus.current = null
    el.focus({ preventScroll: true })
  }
  useEffect(focusWanted)

  useLayoutEffect(() => {
    if (!root.current) return
    const keep = (r: WrappedRound, open?: boolean) => opts.current.keep(r, open)
    const kept = (a: Outcome) => {
      keep(a.round, a.open)
      return a
    }
    setHedgeTerms(opts.current.terms)
    const mounted = mountReward(root.current, {
      round: first.round,
      open: first.open,
      endsAt: first.endsAt,
      onUi: setUi,
      onPanel: (body) =>
        setSlots({
          wallet: body.querySelector('[data-slot="wallet"]'),
          shop: body.querySelector('[data-slot="shop"]'),
        }),
      refresh: () => refreshRound().then(kept),
      pick: (id) =>
        isAugment(id)
          ? pickAugment(id).then(kept)
          : Promise.reject(new Error('not an offer')),
      reload: async () => {
        const state = await loadWrapped()
        if (!state.round?.picked) throw new Error('the pick is not stored')
        return keep(state.round, state.open)
      },
      reread: () => opts.current.reread(),
      shop: () => openShop().then((r) => keep(r)),
      onShopEnded: () => opts.current.refetch(),
      onRefreshFailed: () => toast.error('刷新失败'),
      onFocus: (to) => {
        wantFocus.current = to
        focusWanted()
      },
      active: () => opts.current.active(),
    })
    scene.current = mounted
    return () => {
      mounted.destroy()
      scene.current = null
      window.clearTimeout(release.current)
    }
  }, [first])

  // a round stored or read again since: the scene shows it once it is idle
  useEffect(() => {
    scene.current?.update(props.round, props.open)
  }, [props.round, props.open])

  // The slide's offer is bound from its first touch or key until a moment
  // after it is let go: by then its thumb has landed and the pick has begun.
  const holdSlide = () => {
    window.clearTimeout(release.current)
    scene.current?.hold(true)
  }
  const letGo = () => {
    window.clearTimeout(release.current)
    release.current = window.setTimeout(
      () => scene.current?.hold(false),
      RELEASE_MS
    )
  }

  const shop = async () => {
    if (!scene.current || shopBusy) return
    setShopBusy(true)
    try {
      await scene.current.openShop()
      // the shop's button is gone with the open shop: the focus goes on
      wantFocus.current = 'back'
    } catch {
      toast.error('没开成，请再试一次')
    } finally {
      setShopBusy(false)
    }
  }

  return (
    <div ref={root} className='wrw'>
      <div className='sa' data-r='sa' aria-hidden='true' />
      <div className='stage' data-r='stage'>
        <div className='head' data-r='head'>
          <h2 className='title' data-r='title' />
          <p className='odds' data-r='odds' />
        </div>
        <div data-r='table' />
        <section className='result' data-r='result' aria-live='polite'>
          <GlassCard material='tinted' className='wr-card bg-[#1C1D20]' />
          <div data-r='rbody' />
        </section>
        <p className='foot' data-r='foot' />
        <p className='hint' data-r='hint' aria-live='polite' />
      </div>
      <nav ref={dock} className='dock' data-r='dock' aria-label='年度奖励操作'>
        {ui.phase === 'offer' && (
          <>
            <GlassButton
              material='tinted'
              size='lg'
              className={`wr-refresh ${QUIET}`}
              disabled={!ui.canRefresh}
              iconPosition='start'
              icon={
                <span
                  aria-hidden='true'
                  // a fixed pixel arrow from the scene, no user data
                  dangerouslySetInnerHTML={{ __html: REFRESH_ICON }}
                />
              }
              onClick={() => void scene.current?.refresh()}
            >
              刷新 <span className='cnt'>×{ui.refreshesLeft}</span>
            </GlassButton>
            <div
              className='wr-slide'
              onPointerDownCapture={holdSlide}
              onKeyDownCapture={holdSlide}
              onPointerUp={letGo}
              onPointerCancel={letGo}
              onBlur={letGo}
            >
              <GlassSlideToConfirm
                size='md'
                disabled={!ui.canPick}
                fillClassName={PRIMARY}
                pendingLabel='选定中'
                successLabel='已选定'
                errorLabel='没选上，请再滑一次'
                onConfirm={() => scene.current?.pick()}
              >
                滑动选定
              </GlassSlideToConfirm>
            </div>
          </>
        )}
        {ui.phase === 'result' && (
          <GlassActionButton
            data-step='take'
            material='tinted'
            size='lg'
            className={PRIMARY}
            disabled={ui.busy}
            pendingLabel='收下中'
            successLabel='已收下'
            errorLabel='没收下，请再试一次'
            onAction={() => scene.current?.finish()}
          >
            收下
          </GlassActionButton>
        )}
        {ui.phase === 'done' && (
          <GlassButton
            data-step='back'
            material='tinted'
            size='lg'
            className={PRIMARY}
            disabled={ui.busy}
            onClick={props.onClose}
          >
            回到卡册
          </GlassButton>
        )}
      </nav>
      {slots.wallet &&
        createPortal(
          <GlassButton asChild material='tinted' size='md' className={QUIET}>
            <Link to='/wallet' search={{ tab: 'topup' }}>
              去充值
            </Link>
          </GlassButton>,
          slots.wallet
        )}
      {slots.shop &&
        createPortal(
          <GlassButton
            material='tinted'
            size='md'
            className={PRIMARY}
            disabled={shopBusy}
            onClick={() => void shop()}
          >
            开店
          </GlassButton>,
          slots.shop
        )}
    </div>
  )
}

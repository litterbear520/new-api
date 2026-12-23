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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { useSiteBarStore } from '@/components/site-bar/store'
import { walletKeys } from '@/features/bear-wallet/constants'
import { useAuthStore } from '@/stores/auth-store'

import { giftKey, loadGift, memoKey } from './gift/api'
import { GiftDialog } from './gift/gift-dialog'
import { mayInterrupt, snowsOn, type Season } from './season'
import { Sky } from './sky'
import { setGift, showGift, useXmasStore } from './store'

import './xmas.css'

/** Once per browser tab and account, the dialog opens by itself */
const shownKey = (uid: number) => `xmas26:shown:${uid}`

function wasShown(uid: number): boolean {
  try {
    return window.sessionStorage.getItem(shownKey(uid)) === '1'
  } catch {
    return false
  }
}

function markShown(uid: number) {
  try {
    window.sessionStorage.setItem(shownKey(uid), '1')
  } catch {
    // private mode: it may open again on the next page
  }
}

function GiftHost(props: { uid: number }) {
  const { uid } = props
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { data } = useQuery({
    queryKey: giftKey(uid),
    queryFn: () => loadGift(uid),
    // A waiting gift is checked again when the tab comes back: it may have
    // been opened in another one. A settled answer costs no request then.
    staleTime: 30_000,
    gcTime: Infinity,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    // no answer is no reason to bother anyone: try twice more, then wait
    // for the tab to come back
    retry: 2,
    retryDelay: (attempt) => 4000 * 2 ** attempt,
    meta: { errorToast: false },
  })
  const gift = useXmasStore((s) => s.gift)
  const open = useXmasStore((s) => s.dialogOpen)
  // once used, the dialog stays mounted so it can animate out
  const [used, setUsed] = useState(false)

  const queryClient = useQueryClient()
  useEffect(() => {
    const had = useXmasStore.getState().gift?.state
    // claimed is final here: a late answer from before the claim changes nothing
    if (data === undefined || had === 'claimed') return
    // it waited here and is gone: opened in another tab, and the wallet's
    // figures on this one are from before
    if (data === null && had === 'open') {
      void queryClient.invalidateQueries({ queryKey: walletKeys.all })
    }
    setGift(data)
  }, [data, queryClient])
  // another tab settles the gift: this one hears of it at once
  useEffect(() => {
    const heard = (event: StorageEvent) => {
      if (event.key !== memoKey(uid)) return
      void queryClient.invalidateQueries({ queryKey: giftKey(uid) })
    }
    window.addEventListener('storage', heard)
    return () => window.removeEventListener('storage', heard)
  }, [uid, queryClient])
  useEffect(() => () => setGift(null), [])
  useEffect(() => {
    if (!open) return
    setUsed(true)
    // seen, whoever opened it: it does not open by itself afterwards
    markShown(uid)
  }, [open, uid])

  const waiting = gift?.state === 'open'
  // the title's few glyphs, fetched before the dialog shows them
  useEffect(() => {
    if (waiting) void document.fonts?.load("500 30px 'Xmas Serif'", '圣诞快乐')
  }, [waiting])
  useEffect(() => {
    if (!waiting || open || !mayInterrupt(pathname) || wasShown(uid)) return
    let timer = 0
    const offer = () => {
      // never on top of another dialog: look again in a moment
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) {
        timer = window.setTimeout(offer, 2000)
        return
      }
      markShown(uid)
      showGift(true)
    }
    timer = window.setTimeout(offer, 700)
    return () => window.clearTimeout(timer)
  }, [waiting, open, pathname, uid])

  if (!gift || !(open || used)) return null
  return <GiftDialog gift={gift} uid={uid} open={open} />
}

/** Everything of the season that can wait until the page is idle */
export function Layer(props: { season: Season }) {
  const night = useSiteBarStore((s) => s.darkPages > 0)
  const snows = useRouterState({ select: (s) => snowsOn(s.location.pathname) })
  // the console has its switch in the sidebar: see SnowSwitch
  const inConsole = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === '/_authenticated'),
  })
  const uid = useAuthStore((s) => s.auth.user?.id)
  return (
    <>
      {props.season.decor && snows && <Sky night={night} corner={!inConsole} />}
      {props.season.gift && uid ? <GiftHost key={uid} uid={uid} /> : null}
    </>
  )
}

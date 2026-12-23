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
import { create } from 'zustand'

import { SNOW_KEY } from './season'

/** The 圣诞礼物 as pay-bridge describes it for one account */
export interface Gift {
  /** US dollars */
  amount: number
  /** How long the credit lasts once claimed */
  days: number
  state: 'open' | 'claimed'
  /** Unix seconds: when the credit lapses, once claimed */
  expiresAt: number | null
}

interface XmasState {
  /** null: nothing for this account, or not known yet */
  gift: Gift | null
  dialogOpen: boolean
  /** Counts the times the dialog was closed with the gift still unopened */
  nudges: number
  /** false once the visitor has stopped the snow */
  snowing: boolean
}

export function snowWanted(): boolean {
  try {
    return window.localStorage.getItem(SNOW_KEY) !== 'off'
  } catch {
    return true
  }
}

/** Shared by the bar, the sidebar and the lazily loaded layer */
export const useXmasStore = create<XmasState>(() => ({
  gift: null,
  dialogOpen: false,
  nudges: 0,
  snowing: snowWanted(),
}))

/** Stops the snow or starts it again; the choice outlives the visit */
export function setSnowing(snowing: boolean) {
  useXmasStore.setState({ snowing })
  try {
    if (snowing) window.localStorage.removeItem(SNOW_KEY)
    else window.localStorage.setItem(SNOW_KEY, 'off')
  } catch {
    // private mode: this visit only
  }
}

export function setGift(gift: Gift | null) {
  useXmasStore.setState(gift ? { gift } : { gift: null, dialogOpen: false })
}

export function nudgeGift() {
  useXmasStore.setState((state) => ({ nudges: state.nudges + 1 }))
}

export function showGift(open: boolean) {
  useXmasStore.setState({ dialogOpen: open })
}

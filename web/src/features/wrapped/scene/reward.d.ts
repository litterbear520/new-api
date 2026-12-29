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
import type { AugmentId, HedgeTerms, Outcome, WrappedRound } from '../api'

export interface RewardUi {
  phase: 'offer' | 'result' | 'done'
  busy: boolean
  /** Steps are closed on pay-bridge: nothing can be refreshed or picked */
  closed: boolean
  refreshesLeft: number
  canRefresh: boolean
  canPick: boolean
}

export interface RewardOptions {
  round: WrappedRound
  /** Draw, refresh and pick are open on pay-bridge now */
  open: boolean
  /** Unix seconds: the claim window's end, for the line under the slide */
  endsAt?: number | null
  onUi: (ui: RewardUi) => void
  /** The result panel was rewritten: its slots are new */
  onPanel: (body: HTMLElement) => void
  /**
   * The step's answer, refusals that carry a round included. Rejects with an
   * error marked refused (nothing changed) or with any other error (the
   * answer was lost: the scene reads the state again before going on).
   */
  refresh: () => Promise<Outcome>
  pick: (id: AugmentId) => Promise<Outcome>
  /** 收下: the stored round, read again */
  reload: () => Promise<WrappedRound>
  /** The state read again after a step's answer was lost */
  reread: () => Promise<{ round: WrappedRound | null; open: boolean }>
  shop: () => Promise<WrappedRound>
  /** DD街区's 48 hours ran out while the panel was up */
  onShopEnded: () => void
  onRefreshFailed: () => void
  /** Where focus should go once a step has landed */
  onFocus: (to: 'take' | 'back') => void
  /** Whether keys belong to the scene now */
  active: () => boolean
}

export interface RewardScene {
  refresh: () => Promise<void>
  /** The slide's promise: rejects when the pick did not stand */
  pick: () => Promise<WrappedRound>
  /**
   * The slide is touched (true) or let go (false): while it is held, the
   * selected offer is bound to it and no other card can be selected.
   */
  hold: (on: boolean) => void
  /** A round read again: it replaces what shows once the scene is idle */
  update: (round: WrappedRound, open?: boolean) => void
  /** 收下's promise */
  finish: () => Promise<WrappedRound>
  openShop: () => Promise<void>
  destroy: () => void
}

/**
 * Runs the 年度奖励 in root: it expects the elements marked data-r "sa",
 * "stage", "head", "title", "odds", "table", "result", "rbody", "foot",
 * "hint" and "dock".
 */
export function mountReward(root: HTMLElement, opts: RewardOptions): RewardScene

/** The pixel refresh arrow as an SVG string */
export const REFRESH_ICON: string

/** 对冲基金's numbers as pay-bridge holds them, for the offer card and its lines */
export function setHedgeTerms(terms: HedgeTerms | null | undefined): void

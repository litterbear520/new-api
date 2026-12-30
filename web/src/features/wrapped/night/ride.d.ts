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
import type { NightReport } from './report'
import type { Tickets } from './tickets.js'

export interface NightOptions {
  report: NightReport
  tickets: Tickets
  /** The localStorage key of the account's place, open state and stars */
  key: string
  /** The brand's link to the console was clicked */
  onHome?: (event: MouseEvent) => void
  /** The header's reward button was clicked */
  onReward?: () => void
}

export interface NightScene {
  /** Whether the header offers the reward (once the pack is open), and its words */
  setReward(next: { show?: boolean; label?: string }): void
  /** Whether the reward button is on screen now */
  rewardShown(): boolean
  destroy(): void
}

export function mountNight(root: HTMLElement, options: NightOptions): NightScene

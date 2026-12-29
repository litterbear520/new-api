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
import type { WrappedReport } from '../api'

/** What the pack scene asks React to show */
export interface PackUi {
  phase: 'pack' | 'opening' | 'reveal' | 'album'
  /** 撕开 */
  tear: boolean
  /** 翻开 or 下一张; null hides it */
  next: '翻开' | '下一张' | null
  /** 收下, on the legendary card */
  keep: boolean
  /** 跳过 */
  skip: boolean
  /** The account's name in the header */
  who: boolean
  /** The album's bar: the reward, 保存图片 and 再拆一次 */
  album: boolean
  /** A card is open in the focus view: 关闭 shows */
  focus: boolean
}

export interface PackOptions {
  report: WrappedReport
  onUi: (ui: PackUi) => void
  /** Escape while the reward overlay is open */
  closeReward: () => void
  /**
   * Settles once the card font is in or its wait is over (never rejects):
   * the card faces are drawn after it, so all of them have the same type.
   * The pack shows at once.
   */
  fontReady?: Promise<void>
  /** album: open on the album (an account that picked its reward) */
  start?: 'pack' | 'album'
}

export interface PackScene {
  tear: () => void
  advance: () => void
  keep: () => void
  skip: () => void
  again: () => void
  /** true once the PNG is handed to the browser */
  save: () => Promise<boolean>
  closeFocus: () => void
  setRewardOpen: (open: boolean) => void
  destroy: () => void
}

/**
 * Runs the card pack in root: it expects the elements marked data-wp
 * "stage" (holding "bloom"), "warm", "gflash", "skyHost", "album" and "focus".
 */
export function mountPack(root: HTMLElement, opts: PackOptions): PackScene

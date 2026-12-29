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

*/

/*
 * The fills of the glass controls on the year in review, in the B 微光 look.
 * The kit takes a tinted control's colour from its bg-* class.
 */

/** The one step forward: 撕开, 收下, 领取, 重试 */
export const PRIMARY = 'bg-[#A8C7FA] text-[#062E6F]'
/** Beside it: 跳过, 关闭, 回到卡册 */
export const QUIET = 'bg-[rgb(255_255_255/.06)] text-[#E3E3E3]'
/** The album's other actions, over the cards: solid, so no card shows through */
export const ALBUM = 'bg-[#212123] text-[#E3E3E3]'
/**
 * 领取年度奖励: B's gradient pill. The kit cannot paint glass over a gradient,
 * so this one button keeps the plain fill.
 */
export const REWARD =
  'bg-[linear-gradient(90deg,#4C8DF6,#8B6FD0_55%,#D0687A)] text-white'
/** 查看奖励, once the reward is in: champagne */
export const CLAIMED = 'bg-[#29261F] text-[#F2D59B]'

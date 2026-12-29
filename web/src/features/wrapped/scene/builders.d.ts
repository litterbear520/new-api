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

/** The bear's pixel logo as an SVG string (class "logo") */
export function logoSVG(): string

export const UMI: Record<string, [number, number]>
export const UMI_LINES: [string, string][]
export const STAR_OF: string[]

/** The cards' font as a data URL (see card-font.ts); before it, the system fonts */
export function setCardFont(url: string): void

/** The look (B 微光): every colour of the cards and the art */
export const TH: Record<string, unknown>

/** The card builders for one report: plain data in, SVG strings out */
export function createBuilders(report: WrappedReport): unknown

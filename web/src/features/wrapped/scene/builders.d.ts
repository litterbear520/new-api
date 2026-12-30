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

/** A card picture's size: every picture is CARD_W wide, a card CARD_H tall */
export const CARD_W: number
export const CARD_H: number

/** The bear's pixel logo as an SVG string (class "logo") */
export function logoSVG(mono?: string): string

export const UMI: Record<string, [number, number]>
export const UMI_LINES: [string, string][]
export const STAR_OF: string[]

export type CardFontKey = 'num' | 'text' | 'song'
/** The cards' three faces: the CSS family and weight each file is known by */
export const CARD_FONTS: { key: CardFontKey; family: string; weight: string }[]
/** The cards' faces as data URLs (see card-font.ts); before it, the system fonts */
export function setCardFonts(urls: Partial<Record<CardFontKey, string>>): void

/** One stamped field of a card: a name over a figure */
export interface CardField {
  /** The field's name; a model's id where the field is a model's share */
  k: string
  /** The figure */
  v: string
  /** What stands before the figure (¥, 第) and after it (天, 次, 亿) */
  pre?: string
  u?: string
  /** k is a model's id */
  id?: boolean
}

export interface Card {
  name: string
  /** What qualifies the name on the card: 估算 on 全年省下 */
  note?: string
  /** The headline: a number, a clock time, a model's name or the year's title */
  hero: string
  /** What stands before the headline (¥, 第) and after it (次, 亿, 名) */
  pre?: string
  unit?: string
  /** A fact at the far end of the name's row, or of the headline's (aside) */
  side?: string
  aside?: string
  /** The band of fields under the headline, three at most */
  cells: CardField[]
  /** The words stand over the emblem, not under it */
  flip?: boolean
  /** 0: a coloured plate; 2: the gold one */
  tier: 0 | 2
  legend: boolean
  /** The plate's metal, a key of the builders' skins: cobalt, emerald, bronze, violet, ruby, silver
   *  (silverLow for a place in the lower half) or goldDial */
  metal: string
  /** The fields stand one under another beside the emblem, with no band */
  column?: boolean
  /** The fields stand under the emblem and the headline over it */
  split?: boolean
  /** The place itself is the emblem, and no headline repeats it */
  great?: boolean
}

/** The card builders for one report: plain data in, SVG strings out */
export interface Builders {
  R: WrappedReport
  CARDS: Card[]
  /** Card i read out */
  cardText: (i: number) => string
  /** The cover ('cover') or the closing plate ('end') read out, as cardText reads a card */
  plateText: (key: 'cover' | 'end') => string
  /** The order the cards are turned in, the gold one last */
  ORDER: number[]
  /** The gold card's place */
  LEG: number
  cardSVG: (i: number) => string
  /** Card i's emblem alone, as a mask */
  etchSVG: (i: number) => string
  /** gold: the gold card's back */
  backSVG: (gold?: boolean) => string
  /** The plates that open and close a nine-picture post */
  coverSVG: () => string
  endSVG: () => string
  /** All seven in one square picture, CARD_W on a side */
  posterSVG: () => string
  STAR_OF: string[]
  UMI_LINES: [string, string][]
}
export function createBuilders(report: WrappedReport): Builders

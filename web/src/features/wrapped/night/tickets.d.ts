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

export interface NightMedia {
  fonts: Record<string, string>
  images: { curve: string; dusk: string; dawn: string }
  mark: string
}

export interface CalendarDay {
  i: number
  month: number
  date: string
  count: number
  partial: boolean
  pending: boolean
  num: string
  description: string
  x: number
  y: number
  w: number
  h: number
  row: number
}

export interface CalendarData {
  days: CalendarDay[]
  rows: CalendarDay[][]
  peak: number
  hourly: boolean
  cols: number
  x0: number
  dy: number
}

export interface Tickets {
  load(): Promise<void>
  pack(r: NightReport, scale?: number): HTMLCanvasElement
  front(
    r: NightReport,
    i: number,
    scale?: number,
    print?: boolean,
    scenery?: boolean
  ): HTMLCanvasElement
  back(r: NightReport, i: number, scale?: number): HTMLCanvasElement
  album(r: NightReport, scale?: number): HTMLCanvasElement
  calendarData(r: NightReport): CalendarData
  calendar(
    r: NightReport,
    data: CalendarData,
    selected: number,
    scale?: number,
    editable?: boolean
  ): HTMLCanvasElement | { element: HTMLCanvasElement; select(i: number): void }
  labels: string[]
  values(r: NightReport): string[]
  description(r: NightReport, i: number, back: boolean): string
}

export function createTickets(media: NightMedia): Tickets

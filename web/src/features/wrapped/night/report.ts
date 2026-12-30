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

/**
 * The record the tickets draw (night/tickets.js): the design page's sample
 * shape, read from pay-bridge's report.
 */
export interface NightReport {
  year: number
  name: string
  title: string
  firstRequest: { date: string; time: string; model: string }
  requests: number
  tokens: number
  promptTokens: number
  cacheTokens: number
  completionTokens: number
  activeDays: number
  streak: number
  peakHour: number
  hours: number[]
  latestCall: { time: string; date: string; model: string }
  lateNights: number
  weekendShare: number
  /** The last day the record covers: today, or the year's last day */
  through: string
  /** How many models the account called */
  models: number
  model: { name: string; requests: number; tokens: number; days: number }
  peak: { date: string; requests: number }
  /** Calls per day, from the first call's day to through */
  daily: number[]
  /** The largest single request: only for an account with one active day */
  biggest?: { tokens: number; model: string }
  /**
   * Where the hourly report stands: through's date, the hour whose calls may
   * still be coming in (later hours are not counted yet), and whether the
   * year is over, when nothing is still being counted.
   */
  clock: { date: string; hour: number; final: boolean }
}

/** Taipei time (UTC+8, no summer time), which the report's days and hours are in */
const TPE_MS = 8 * 3600 * 1000
/**
 * The report is rebuilt every hour a few minutes past the hour: for the first
 * quarter of an hour the hour before may not be in it in full yet.
 */
const SETTLE_MS = 15 * 60 * 1000

const tpe = (ms: number) => new Date(ms + TPE_MS).toISOString()

/** The report as the tickets read it, at the time now (ms since the epoch) */
export function nightReport(report: WrappedReport, now: number): NightReport {
  const year = report.year ?? 2026
  const last = `${year}-12-31`
  const daily = report.daily ?? []
  // the last day with a call: a clock that runs behind still shows it
  const lastActive = daily.reduce(
    (at, d) => (d.requests > 0 && d.date > at ? d.date : at),
    ''
  )
  const stamp = tpe(now - SETTLE_MS)
  let through = stamp.slice(0, 10)
  if (through < lastActive) through = lastActive
  if (through > last) through = last
  const final = stamp.slice(0, 10) > last
  const first = report.firstRequest ?? {
    date: report.since,
    time: '',
    model: report.mainModel?.name ?? '',
  }
  const calls = daily
    .filter((d) => d.date >= first.date && d.date <= through)
    .map((d) => d.requests)
  const activeDays =
    report.activeDays ?? daily.filter((d) => d.requests > 0).length
  const main = report.mainModel ?? report.models[0]
  const biggest = report.biggestRequest
  return {
    year,
    name: report.name,
    title: report.title?.name ?? '小熊伙伴',
    firstRequest: first,
    requests: report.requests,
    tokens: report.tokens,
    promptTokens: report.promptTokens ?? 0,
    cacheTokens: report.cacheTokens ?? 0,
    completionTokens: report.completionTokens ?? 0,
    activeDays,
    streak: report.streak,
    peakHour: report.peakHour,
    hours: report.hours,
    latestCall: report.latestCall ?? {
      time: report.lastRequest.slice(11, 16),
      date: report.lastRequest.slice(0, 10),
      model: main?.name ?? '',
    },
    lateNights: report.lateNights ?? 0,
    weekendShare: report.weekendShare,
    through,
    models: report.models.length,
    model: {
      name: main?.name ?? '',
      requests: main?.requests ?? 0,
      tokens: main?.tokens ?? 0,
      days: main?.days ?? 0,
    },
    peak: {
      date: report.busiestDay.date,
      requests: report.busiestDay.requests,
    },
    daily: calls.length ? calls : [report.requests],
    ...(activeDays === 1 && biggest
      ? { biggest: { tokens: biggest.tokens, model: biggest.model } }
      : {}),
    clock: { date: through, hour: Number(stamp.slice(11, 13)), final },
  }
}

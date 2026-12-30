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
import { api } from '@/lib/api'

/**
 * pay-bridge's 2026 year in review: one account's report and its reward
 * round. Everything the page shows of the round (the tier, the three offers,
 * the one refresh, the coin and the dice) is drawn and stored there first.
 *
 * GET  /pay/wrapped          → {wrapped: Wire | null}   null: the feature is off
 * POST /pay/wrapped/draw     → {result, wrapped}  drawn | already (200), closed (409)
 * POST /pay/wrapped/refresh  → {result, wrapped}  refreshed | already (200);
 *                                                 picked | no_round | closed (409)
 * POST /pay/wrapped/pick     → {result, wrapped}  body {id}; picked | already (200),
 *                                                 bad_offer (400), taken | no_round | closed (409)
 * POST /pay/wrapped/shop     → {result, wrapped}  opened | already (200), closed (409)
 *
 * Any of them may answer 401 or 502. A token that may not read the wallet gets
 * 401 for all of them, and an account outside a staged opening gets
 * {wrapped: null}: the page treats both as the feature being off. Every step is stored before the reply,
 * so sending it again reads the same result back; a refused step still
 * carries the stored state, which then stands.
 */
export const WRAPPED_URL = '/pay/wrapped'

/** The claim window closes at this moment (2027-01-07 23:59:59 台北时间) */
export const CLAIM_END = Date.parse('2027-01-08T00:00:00+08:00')

/** The scene's names for the tiers: p 彩色 (prismatic), g 金 (gold) */
export type Tier = 'p' | 'g'

export const AUGMENT_IDS = [
  'credit66',
  'hedge',
  'egg',
  'lux',
  'dice',
  'credit33',
  'dd',
  'tree',
  'bet',
  'greed',
] as const
export type AugmentId = (typeof AUGMENT_IDS)[number]

/**
 * The round as the reward scene reads it, made from pay-bridge's round and
 * payouts by toRound().
 */
export interface WrappedRound {
  tier: Tier
  /** The three on the table now */
  offer: AugmentId[]
  /** 1 before the refresh, 0 after it */
  refreshes_left: number
  /** Set once picked; the pick is final */
  picked: AugmentId | null
  /** 黄金赌约: the coin, thrown at the pick */
  coin: 'heads' | 'tails' | null
  /** 意料之中的意外: the first four dice, rolled at the pick */
  dice: number[] | null
  /** Unix seconds; null before the pick */
  picked_at: number | null
  /** 金蛋: its feeding days, and once settled its payout (hatched or cracked) */
  egg: Egg | null
  /** 摇钱树: its use days and their payouts */
  tree: Tree | null
  /** DD街区 */
  shop: Shop | null
  /**
   * The payout made at the pick, as pay-bridge has it now. null: nothing is
   * paid at the pick (金蛋, DD街区) or the pick is not made.
   */
  paid: PaidState | null
  /** The pick's payouts after it, by due day: later rolls, parcels, pouches */
  later: LaterPayout[]
  /** 对冲基金: its bonus on the next top-up */
  hedge: Hedge | null
  /**
   * Unix seconds: the end of the pick's last window to act in or be paid in
   * (a payout's due day, the hedge's and the shop's windows, the egg's and
   * the tree's). 0 before the pick.
   */
  until_at: number
  /** Something of the pick is still to be settled or sent */
  unsettled: boolean
}

/** One payout, as far as the page words it */
export interface Payout {
  amount_usd: number | null
  paid: PaidState
}

export interface Egg {
  /** Unix seconds: the feeding window's end */
  until: number | null
  feeds: number
  need: number
  settled: boolean
  /** Once settled: the full prize (hatched) or the smaller one (cracked) */
  payout: Payout | null
}

export interface Tree {
  /** Unix seconds: the last moment a use day still counts */
  until: number | null
  days: number
  max: number
  settled: boolean
  /** The use days' payouts so far: bound, and not sent yet */
  paid_usd: number
  waiting_usd: number
}

export interface Shop {
  /** Unix seconds: the shop can be opened until then */
  open_until: number | null
  /** null until the shop is opened */
  ends_at: number | null
  /** The 90% rebate, once worked out */
  rebate: Payout | null
}

/**
 * A payout as the page words it (toPaid() decides it from pay-bridge's state):
 * done 已到账, paying 发放中, waiting 待发放 (due and not sent yet, held at
 * the spending cap, or a dry run: never 已到账), later (not due yet: the page
 * shows its day), none (worked out to $0).
 */
export type PaidState = 'done' | 'paying' | 'waiting' | 'later' | 'none'

export interface LaterPayout {
  kind: string
  /** Unix seconds */
  due_at: number
  /** null for a roll not due yet */
  amount_usd: number | null
  /** 意料之中的意外: the faces, once the roll is due */
  dice: number[] | null
  paid: PaidState
}

export interface Hedge {
  /**
   * open: no top-up has taken it yet; paying: a top-up has, its bonus is not
   * sent yet; paid; dry (a dry run); expired: no top-up in time
   */
  state: 'open' | 'paying' | 'paid' | 'dry' | 'expired'
  /** Unix seconds: a top-up counts until then */
  until: number | null
  /** The bonus, once a top-up has taken it; 0 when the top-up's own was larger */
  bonus_usd: number | null
  /**
   * The bonus's payout, once pay-bridge lists it. none: the top-up's own
   * bonus was larger, so the hedge is used up and adds nothing.
   */
  paid: PaidState | null
  /** Dollars of bonus per yuan of the top-up; null from a pay-bridge that does not say */
  mult: number | null
  /** The most the top-up's whole bonus comes to, in dollars; null as above */
  cap_usd: number | null
  /** How many days the bonus lasts once sent; null as above */
  bonus_days: number | null
  /** The smallest top-up, in yuan, that takes it; 0 when any does */
  min_pay: number
}

/** 对冲基金's numbers as pay-bridge holds them, before and after the pick */
export interface HedgeTerms {
  mult: number
  cap_usd: number
  bonus_days: number
  min_pay: number
  /** Days after the pick in which the top-up counts */
  days: number | null
}

interface Rank {
  value: number
  beat: number
  place: number
  of: number
}

interface ModelUse {
  name: string
  family: string
  requests?: number
  tokens: number
  days: number
}

type RankKey =
  | 'requests'
  | 'tokens'
  | 'peakDay'
  | 'streak'
  | 'models'
  | 'nightShare'
  | 'weekendShare'

/** The fields of the year's report the pages read (pay-bridge sends more) */
export interface WrappedReport {
  name: string
  userNumber: number
  /** The year the report is of; a report without it is 2026's */
  year?: number
  /** The day the site opened: the 全年 Token card's record starts there */
  siteOpened?: string
  since: string
  /** The account's first call: the cover says when it was and to which model */
  firstRequest?: { date: string; time: string; model: string }
  lastRequest: string
  requests: number
  tokens: number
  /** Input, output and cached input, of which tokens is the first two */
  promptTokens?: number
  completionTokens?: number
  cacheTokens?: number
  activeDays?: number
  streak: number
  peakHour: number
  hours: number[]
  nightShare: number
  weekendShare: number
  /**
   * The call furthest into any night, and the days with a call in the small
   * hours. A report built before pay-bridge counted them has neither.
   */
  latestCall?: { time: string; date: string; model: string }
  lateNights?: number
  busiestDay: { date: string; requests: number; tokens: number }
  /** The largest single request of the year */
  biggestRequest?: { tokens: number; model: string; date: string } | null
  daily: { date: string; requests: number; tokens: number }[]
  models: ModelUse[]
  mainModel: ModelUse | null
  /** 实付 (spent) can be close to ¥0 for an account that ran on free credit */
  money: {
    spentCny: number
    paidCny?: number
    officialCny: number
    savedCny: number
  }
  ranks: Record<RankKey, Rank> & { activeDays?: Rank }
  /** The same places among every account that called, not only the active ones */
  ranksAll?: { tokens: Rank } & Partial<Record<RankKey | 'activeDays', Rank>>
  /** This account's share of the whole site's tokens */
  site: { share: number }
  title: { id: string; name: string } | null
}

/** What the page knows of one account's year in review */
export interface WrappedState {
  /** pay-bridge answered 401: shown as off, but not remembered as off */
  unauthorized?: true
  /**
   * {wrapped: null}: the feature is off, or this account is outside a staged
   * opening. Either may change at any moment, unlike eligible: false.
   */
  off?: true
  eligible: boolean
  /** Draw, refresh and pick are open on pay-bridge now */
  open: boolean
  /** Unix seconds; the page uses CLAIM_END when this is missing */
  claim_ends_at: number | null
  report: WrappedReport | null
  round: WrappedRound | null
  /** null from a pay-bridge that does not say them: the pages keep their own */
  hedge_terms: HedgeTerms | null
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object'

export const isAugment = (v: unknown): v is AugmentId =>
  (AUGMENT_IDS as readonly unknown[]).includes(v)

const numOrNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null

const TIERS: Record<string, Tier> = { prismatic: 'p', gold: 'g' }

/** The kinds of payout that can fall due at the pick itself */
const AT_PICK = new Set(['credit', 'parcel', 'dice', 'pouch', 'bet'])

/**
 * pay-bridge's state of a payout (scheduled | paying | done | dry | none), as
 * the page words it. The only place this is decided. scheduled covers a
 * payout before its day, one due and waiting for the operator's release, and
 * one held at the spending cap: due_at tells them apart.
 */
const PAID: Record<string, PaidState> = {
  done: 'done',
  paying: 'paying',
  scheduled: 'waiting',
  dry: 'waiting',
  none: 'none',
}

export function toPaid(grant: unknown, now: number): PaidState | null {
  if (!isObject(grant) || typeof grant.state !== 'string') return null
  const paid = PAID[grant.state]
  if (!paid) return null
  if (paid === 'waiting' && grant.state === 'scheduled') {
    const due = numOrNull(grant.due_at)
    if (due !== null && due * 1000 > now) return 'later'
  }
  return paid
}

const isGrant = (g: unknown): g is Record<string, unknown> =>
  isObject(g) && typeof g.kind === 'string'

/** The payout made at the pick, if the pick made one */
function atPick(grants: unknown, pickedAt: unknown) {
  if (!Array.isArray(grants) || typeof pickedAt !== 'number') return null
  const found: unknown = grants.find(
    (g) =>
      isGrant(g) &&
      AT_PICK.has(g.kind as string) &&
      (g.seq ?? 0) === 0 &&
      g.due_at === pickedAt
  )
  return isGrant(found) ? found : null
}

const asDice = (v: unknown): number[] | null =>
  Array.isArray(v) &&
  v.length === 4 &&
  v.every((d) => Number.isInteger(d) && d >= 1 && d <= 6)
    ? (v as number[])
    : null

/** The pick's payouts after the one at the pick, the hedge's bonus apart */
function laterPayouts(
  grants: unknown,
  first: unknown,
  pickedAt: unknown,
  now: number
): LaterPayout[] {
  if (!Array.isArray(grants) || typeof pickedAt !== 'number') return []
  const out: LaterPayout[] = []
  for (const g of grants) {
    if (g === first || !isGrant(g) || g.kind === 'hedge') continue
    if (!AT_PICK.has(g.kind as string)) continue
    const due = numOrNull(g.due_at)
    const paid = toPaid(g, now)
    if (due === null || due <= pickedAt || !paid) continue
    out.push({
      kind: g.kind as string,
      due_at: due,
      amount_usd: numOrNull(g.amount),
      dice: asDice(g.dice),
      paid,
    })
  }
  return out.sort((a, b) => a.due_at - b.due_at)
}

const HEDGE_STATES = new Set(['open', 'paying', 'paid', 'dry', 'expired'])

const positive = (v: unknown): number | null => {
  const n = numOrNull(v)
  return n !== null && n > 0 ? n : null
}

function toHedge(raw: unknown, grants: unknown, now: number): Hedge | null {
  if (!isObject(raw) || typeof raw.state !== 'string') return null
  if (!HEDGE_STATES.has(raw.state)) return null
  return {
    state: raw.state as Hedge['state'],
    until: numOrNull(raw.until),
    bonus_usd: numOrNull(raw.bonus),
    paid: toPaid(grantOf(grants, 'hedge'), now),
    mult: positive(raw.mult),
    cap_usd: positive(raw.cap),
    bonus_days: positive(raw.bonus_days),
    min_pay: positive(raw.min_pay) ?? 0,
  }
}

function toHedgeTerms(raw: unknown): HedgeTerms | null {
  if (!isObject(raw)) return null
  const mult = positive(raw.mult)
  const cap = positive(raw.cap)
  const days = positive(raw.bonus_days)
  if (!mult || !cap || !days) return null
  return {
    mult,
    cap_usd: cap,
    bonus_days: days,
    min_pay: positive(raw.min_pay) ?? 0,
    days: positive(raw.days),
  }
}

/** One payout of the grants list, as far as the scene needs it */
function grantOf(grants: unknown, kind: string, seq = 0) {
  if (!Array.isArray(grants)) return null
  const found = grants.find(
    (g) => isObject(g) && g.kind === kind && (g.seq ?? 0) === seq
  )
  return isObject(found) ? found : null
}

/** pay-bridge's round and payouts as the scene reads them, or null */
export function toRound(
  raw: unknown,
  grants: unknown,
  now = Date.now()
): WrappedRound | null {
  if (!isObject(raw)) return null
  const tier = typeof raw.tier === 'string' ? TIERS[raw.tier] : undefined
  if (!tier) return null
  const offer = Array.isArray(raw.offers) ? raw.offers : []
  if (offer.length !== 3 || !offer.every(isAugment)) return null
  const picked = raw.pick == null ? null : raw.pick
  if (picked !== null && !isAugment(picked)) return null
  const coin = raw.coin === 'heads' || raw.coin === 'tails' ? raw.coin : null
  if (picked === 'bet' && !coin) return null
  // the first roll is stored with the pick, so the pick's reply carries it
  const dice = asDice(grantOf(grants, 'dice')?.dice)
  if (picked === 'dice' && !dice) return null
  const first = picked ? atPick(grants, raw.picked_at) : null
  const pickedAt = picked ? numOrNull(raw.picked_at) : null
  const later = picked ? laterPayouts(grants, first, raw.picked_at, now) : []
  const hedge = picked === 'hedge' ? toHedge(raw.hedge, grants, now) : null
  const shop = toShop(raw.shop, grants, now)
  const egg = toEgg(raw.egg, grants, now)
  const tree = toTree(raw.tree, grants, now)
  const ends = [
    pickedAt ?? 0,
    ...later.map((g) => g.due_at),
    hedge?.state === 'open' ? (hedge.until ?? 0) : 0,
    shop && !shop.ends_at ? (shop.open_until ?? 0) : 0,
    shop?.ends_at ?? 0,
    egg?.until ?? 0,
    tree?.until ?? 0,
  ]
  return {
    tier,
    offer,
    refreshes_left: raw.refreshed ? 0 : 1,
    picked,
    coin,
    dice,
    picked_at: pickedAt,
    egg,
    tree,
    shop,
    paid: picked ? toPaid(first, now) : null,
    later,
    hedge,
    until_at: picked ? Math.max(...ends) : 0,
    unsettled: !!picked && isUnsettled(grants, { hedge, shop, egg, tree }),
  }
}

const OPEN_PAID = new Set<PaidState>(['waiting', 'paying', 'later'])

const payoutOf = (g: unknown, now: number): Payout | null => {
  const paid = toPaid(g, now)
  return paid && isObject(g) ? { amount_usd: numOrNull(g.amount), paid } : null
}

function toShop(raw: unknown, grants: unknown, now: number): Shop | null {
  if (!isObject(raw)) return null
  return {
    open_until: numOrNull(raw.open_until),
    ends_at: numOrNull(raw.ends_at),
    rebate: payoutOf(grantOf(grants, 'dd'), now),
  }
}

function toEgg(raw: unknown, grants: unknown, now: number): Egg | null {
  if (!isObject(raw)) return null
  return {
    until: numOrNull(raw.until),
    feeds: numOrNull(raw.feeds) ?? 0,
    need: numOrNull(raw.need) ?? 10,
    settled: raw.settled === true,
    payout: payoutOf(grantOf(grants, 'egg'), now),
  }
}

function toTree(raw: unknown, grants: unknown, now: number): Tree | null {
  if (!isObject(raw)) return null
  let paid = 0
  let waiting = 0
  // a use day's payout has the Taipei date as its seq: summed, never counted
  for (const g of Array.isArray(grants) ? grants : []) {
    if (!isGrant(g) || g.kind !== 'tree') continue
    const state = toPaid(g, now)
    const amount = numOrNull(g.amount) ?? 0
    if (state === 'done') paid += amount
    else if (state && OPEN_PAID.has(state)) waiting += amount
  }
  return {
    until: numOrNull(raw.until),
    days: numOrNull(raw.days) ?? 0,
    max: numOrNull(raw.max) ?? 20,
    settled: raw.settled === true,
    paid_usd: paid,
    waiting_usd: waiting,
  }
}

/** Anything of the pick that pay-bridge has not finished: a payout not sent, a window not settled */
function isUnsettled(
  grants: unknown,
  r: Pick<WrappedRound, 'hedge' | 'shop' | 'egg' | 'tree'>
): boolean {
  // not sent yet, or being sent; a dry run's payouts are final
  const open = (Array.isArray(grants) ? grants : []).some(
    (g) => isGrant(g) && (g.state === 'scheduled' || g.state === 'paying')
  )
  if (open) return true
  if (r.hedge?.state === 'paying') return true
  if (r.egg && !r.egg.settled) return true
  if (r.tree && !r.tree.settled) return true
  // the shop has run: its rebate is worked out after it
  return !!r.shop?.ends_at && !r.shop.rebate
}

const OFF: WrappedState = {
  eligible: false,
  open: false,
  claim_ends_at: null,
  report: null,
  round: null,
  hedge_terms: null,
}

/** The {wrapped} of any answer; throws on anything that is not one */
export function parseState(body: unknown): WrappedState {
  if (!isObject(body) || !('wrapped' in body)) {
    throw new Error('not an answer about the year in review')
  }
  const w = body.wrapped
  // the feature is off on pay-bridge, or not open to this account yet
  if (w === null) return { ...OFF, off: true }
  if (!isObject(w) || typeof w.eligible !== 'boolean') {
    throw new Error('not an answer about the year in review')
  }
  const report = isObject(w.report)
    ? (w.report as unknown as WrappedReport)
    : null
  const round = w.round == null ? null : toRound(w.round, w.grants)
  if (w.round != null && !round) {
    throw new Error('not a round this page can read')
  }
  return {
    eligible: w.eligible && !!report,
    open: w.open === true,
    claim_ends_at: numOrNull(w.ends_at),
    report,
    round,
    hedge_terms: toHedgeTerms(w.hedge_terms),
  }
}

/** How long a request may hang before it counts as failed */
const TIMEOUT_MS = 15_000

/** Where the query cache keeps one account's year in review */
export const wrappedKey = (uid: number) => ['wrapped', uid] as const

/**
 * The account's year in review. On the console it is an extra: it never
 * signs anyone out and shows no error, and a 401 reads as nothing to show.
 * With signIn (/wrapped itself), a 401 goes the app's usual way: the session
 * is renewed and the request sent again, or the browser goes to sign in.
 */
export async function loadWrapped(
  opts: { signIn?: boolean } = {}
): Promise<WrappedState> {
  const signIn = !!opts.signIn
  const res = await api.get(WRAPPED_URL, {
    skipErrorHandler: !signIn,
    skipAuthRefresh: !signIn,
    timeout: TIMEOUT_MS,
    validateStatus: (status) => !signIn || status !== 401,
  })
  // a token without wallet access: as if the feature were off
  if (res.status === 401) return { ...OFF, unauthorized: true }
  if (res.status !== 200) {
    throw new Error(`pay-bridge did not answer (${res.status})`)
  }
  return parseState(res.data)
}

type Step = 'draw' | 'refresh' | 'pick' | 'shop'

/** What pay-bridge answered a step with: its word, the round it stored, and whether steps are open */
export interface Outcome {
  result: string
  round: WrappedRound
  open: boolean
}

/**
 * The step reached pay-bridge and was answered without a round (409 closed
 * with nothing stored, no_round): nothing changed. Any other failure (a
 * timeout, a dropped connection, 502) leaves it unknown whether the step was
 * stored, and the page reads the state again before offering anything.
 */
export class Refused extends Error {
  /** How the scene, which does not import this module, tells a refusal apart */
  readonly refused = true
  constructor(
    readonly step: Step,
    readonly result: string
  ) {
    super(`pay-bridge refused ${step} (${result})`)
  }
}

/**
 * Sends one step and returns what pay-bridge stored, refusals included: a
 * refusal that carries a round (400 bad_offer, 409 picked, taken, closed)
 * is what stands now, and its result word says why.
 */
async function change(step: Step, body?: { id: AugmentId }): Promise<Outcome> {
  const res = await api.post(`${WRAPPED_URL}/${step}`, body ?? {}, {
    skipErrorHandler: true,
    timeout: TIMEOUT_MS,
    // a 401 goes the usual way: refresh the session, then send it again
    validateStatus: (status) => status !== 401,
  })
  const result = isObject(res.data) ? String(res.data.result) : ''
  if ([200, 400, 409].includes(res.status) && isObject(res.data)) {
    const state = parseState(res.data)
    if (state.round) return { result, round: state.round, open: state.open }
    if (res.status !== 200) throw new Refused(step, result)
  }
  throw new Error(`pay-bridge did not answer ${step} (${res.status} ${result})`)
}

export const drawRound = async () => (await change('draw')).round

/** The new offers; or the stored round as it stands (refresh spent, picked elsewhere, closed) */
export const refreshRound = () => change('refresh')

/**
 * The pick, bound to the offer's id. Resolves with whatever stands: this
 * pick, a pick made elsewhere (taken), or new offers (bad_offer) or a closed
 * round with nothing picked. Rejects with Refused, or with a transport error
 * that leaves the pick unknown.
 */
export const pickAugment = (id: AugmentId) => change('pick', { id })

/** The round as it stands after 开店: opened, or past its days to open (closed) */
export const openShop = async () => (await change('shop')).round

/** The end of the claim window, from pay-bridge when it says */
export function claimEnd(state: Pick<WrappedState, 'claim_ends_at'>): number {
  return state.claim_ends_at ? state.claim_ends_at * 1000 : CLAIM_END
}

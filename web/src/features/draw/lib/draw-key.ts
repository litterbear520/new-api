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
import {
  createApiKey,
  fetchTokenKey,
  searchApiKeys,
  updateApiKey,
} from '@/features/keys/api'
import { API_KEY_STATUS, NEW_KEY_GROUP } from '@/features/keys/constants'
import type { ApiKey } from '@/features/keys/types'
import { createServerError } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { DRAW_TOKEN_NAME, STORAGE_KEYS } from '../constants'

/*
 * The console session can't call /v1/images, so the page draws with its own
 * API token, 「网页画图」: the image models, and the model the drawing page's
 * web searches are billed to (bear-draw's search.ts); unlimited quota (the
 * account balance still applies), no expiry. Revealing a key is audited and rate
 * limited (20 per 20 minutes), so the key is revealed once and kept in this
 * browser until nobody is signed in here (see forgetDrawKeyWhenSignedOut). A
 * deleted token is created again on the next picture.
 */

/**
 * `allows`: the models the token may draw with when it was last looked at,
 * null for any; copies kept before it was have none, so they are looked at
 * once before the next picture.
 */
type CachedKey = {
  uid: number
  id: number
  key: string
  allows?: string[] | null
}

const REASONS = {
  disabled: 'The drawing token is disabled',
  missing: 'The drawing token could not be created',
  switched: 'The account changed while the drawing token was loading',
} as const

export class DrawKeyError extends Error {
  constructor(public reason: keyof typeof REASONS) {
    super(REASONS[reason])
  }
}

function readCache(): CachedKey | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.key)
    return raw ? (JSON.parse(raw) as CachedKey) : null
  } catch {
    return null
  }
}

function writeCache(value: CachedKey | null) {
  try {
    if (value) localStorage.setItem(STORAGE_KEYS.key, JSON.stringify(value))
    else localStorage.removeItem(STORAGE_KEYS.key)
  } catch {
    // Private mode: the key is revealed again next time.
  }
}

async function findToken(): Promise<ApiKey | null> {
  const res = await searchApiKeys({ keyword: DRAW_TOKEN_NAME, p: 1, size: 50 })
  if (!res.success) throw createServerError(res, 'Failed to load API keys')
  const items = res.data?.items ?? []
  const mine = items.filter((item) => item.name === DRAW_TOKEN_NAME)
  return (
    mine.find((item) => item.status === API_KEY_STATUS.ENABLED) ??
    mine[0] ??
    null
  )
}

async function createToken(models: string[]) {
  const res = await createApiKey({
    name: DRAW_TOKEN_NAME,
    remain_quota: 0,
    expired_time: -1,
    unlimited_quota: true,
    model_limits_enabled: models.length > 0,
    model_limits: models.join(','),
    allow_ips: '',
    allow_user_quota_query: false,
    group: NEW_KEY_GROUP,
    auto_groups: [],
    cross_group_retry: false,
  })
  if (!res.success) throw createServerError(res, 'Failed to create API key')
}

/**
 * Adds image models the token doesn't allow yet (new models on the site);
 * returns the models it allows now, null for any.
 */
async function allowModels(
  token: ApiKey,
  models: string[]
): Promise<string[] | null> {
  if (!token.model_limits_enabled) return null
  const allowed = new Set((token.model_limits ?? '').split(',').filter(Boolean))
  const missing = models.filter((m) => !allowed.has(m))
  if (!missing.length) return [...allowed]
  const res = await updateApiKey({
    id: token.id,
    name: token.name,
    remain_quota: token.remain_quota,
    expired_time: token.expired_time,
    unlimited_quota: token.unlimited_quota,
    model_limits_enabled: true,
    model_limits: [...allowed, ...missing].join(','),
    allow_ips: token.allow_ips ?? '',
    allow_user_quota_query: token.allow_user_quota_query,
    group: token.group ?? '',
    auto_groups: token.auto_groups ?? [],
    cross_group_retry: token.cross_group_retry,
  })
  if (!res.success) throw createServerError(res, 'Failed to update API key')
  return [...allowed, ...missing]
}

async function resolveKey(uid: number, models: string[]): Promise<string> {
  let token = await findToken()
  if (!token) {
    await createToken(models)
    token = await findToken()
  }
  if (!token) throw new DrawKeyError('missing')
  if (token.status !== API_KEY_STATUS.ENABLED) {
    throw new DrawKeyError('disabled')
  }
  const allows = await allowModels(token, models)
  const res = await fetchTokenKey(token.id)
  if (!res.success || !res.data?.key) {
    throw createServerError(res, 'Failed to load API keys')
  }
  // Signed out (or someone else signed in) while the key was loading: the
  // key belongs to the old account, so neither keep nor use it.
  if (useAuthStore.getState().auth.user?.id !== uid) {
    throw new DrawKeyError('switched')
  }
  const key = `sk-${res.data.key}`
  writeCache({ uid, id: token.id, key, allows })
  return key
}

/**
 * The kept key's token before a picture with a model it was not seen to
 * allow (e.g. made before the account had the model): the model is added
 * to it first, so the picture is not turned down. The key stays the same,
 * so it is not revealed again; a token gone or replaced is made again.
 */
async function widenKey(
  uid: number,
  cached: CachedKey,
  models: string[]
): Promise<string> {
  const token = await findToken()
  if (!token || token.id !== cached.id) {
    writeCache(null)
    return resolveKey(uid, models)
  }
  if (token.status !== API_KEY_STATUS.ENABLED) {
    throw new DrawKeyError('disabled')
  }
  const allows = await allowModels(token, models)
  if (useAuthStore.getState().auth.user?.id !== uid) {
    throw new DrawKeyError('switched')
  }
  writeCache({ ...cached, allows })
  return cached.key
}

const allowsModel = (cached: CachedKey, model: string) =>
  cached.allows === null || (cached.allows?.includes(model) ?? false)

/** One lookup at a time per account, never shared across accounts. */
const inflight = new Map<number, Promise<string>>()

function once(uid: number, run: () => Promise<string>): Promise<string> {
  let pending = inflight.get(uid)
  if (!pending) {
    pending = run().finally(() => inflight.delete(uid))
    inflight.set(uid, pending)
  }
  return pending
}

/**
 * The key for drawing with `model`, one of the account's `models`: a
 * token not seen to allow it is given it first (widenKey). `fresh` skips
 * this browser's copy (e.g. after a 401).
 */
export function getDrawKey(
  uid: number,
  models: string[],
  model: string,
  fresh = false
): Promise<string> {
  const all = models.includes(model) ? models : [...models, model]
  const cached = readCache()
  if (!fresh && cached && cached.uid === uid) {
    if (allowsModel(cached, model)) return Promise.resolve(cached.key)
    return once(uid, () => widenKey(uid, cached, all))
  }
  if (fresh) writeCache(null)
  return once(uid, () => resolveKey(uid, all))
}

/**
 * The key never expires and spends the account's balance, so it must not
 * outlive the session in this browser: it is dropped whenever nobody is
 * signed in (signed out here or in another tab, or a session that had
 * expired when the page loaded). Returns the unsubscribe function.
 */
export function forgetDrawKeyWhenSignedOut(): () => void {
  const check = () => {
    const { user, bootstrapState } = useAuthStore.getState().auth
    if (!user && bootstrapState === 'complete') writeCache(null)
  }
  check()
  return useAuthStore.subscribe(check)
}

/** Once per visit: make sure the token still allows every image model. */
export async function syncDrawToken(uid: number, models: string[]) {
  const cached = readCache()
  if (!cached || cached.uid !== uid || !models.length) return
  const token = await findToken()
  if (!token || token.id !== cached.id) {
    writeCache(null)
    return
  }
  const allows = await allowModels(token, models)
  const now = readCache()
  if (now?.uid === uid && now.id === token.id) writeCache({ ...now, allows })
}

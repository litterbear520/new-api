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
import { getImageBlob } from '@/features/draw/lib/storage'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { STORAGE_KEYS } from '../../constants'
import type { BrandKit } from '../../types'
import { brandOf } from '../brand-kit'

/*
 * The one part of 我的素材 the page loads up front. The planner and older
 * builds read the brand kit from `bear-draw.brand.<uid>`; 我的素材 writes
 * it there and keeps a copy of what it wrote. When the two differ (an
 * older build or the old brand dialog wrote it, or 我的素材 never looked),
 * or an older build deleted the logo's picture, the library's code loads
 * and takes the change in or copies the logo again (brand-sync.ts).
 */

export const brandKey = (uid: number) => `${STORAGE_KEYS.brand}.${uid}`
export const notesKey = (uid: number) => `bear-draw.assets.${uid}`

/** The brand kit key is not what 我的素材 last wrote there. */
export function brandOutOfStep(uid: number): boolean {
  try {
    const notes = localStorage.getItem(notesKey(uid))
    if (notes == null) return true
    const sent = (JSON.parse(notes) as { sent?: unknown }).sent
    const wrote = sent == null ? null : JSON.stringify(sent)
    return localStorage.getItem(brandKey(uid)) !== wrote
  } catch {
    // No localStorage: there is no brand kit either.
    return false
  }
}

/**
 * The logo 我的素材 wrote with the brand kit has no picture: an older
 * build deleted it with a project the planner sent it in.
 */
async function logoGone(uid: number): Promise<boolean> {
  try {
    const notes = JSON.parse(localStorage.getItem(notesKey(uid)) ?? 'null')
    const id = (notes as { sent?: BrandKit | null } | null)?.sent?.logo?.id
    return typeof id === 'string' && !(await getImageBlob(id, 'thumb'))
  } catch {
    // Unreadable: the next visit looks again.
    return false
  }
}

async function settleBrand(uid: number) {
  if (!brandOutOfStep(uid) && !(await logoGone(uid))) return
  void import('./brand-sync')
    .then((m) => m.reconcile(uid))
    .catch(() => {
      // Tried again on the next visit.
    })
}

/**
 * Keeps the brand kit in step while the page is open: once it is idle,
 * and whenever another tab changes the key (whose kit this tab then uses
 * too). Returns a stop.
 */
export function watchBrand(uid: number): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && e.key !== brandKey(uid)) return
    if (useBearDrawStore.getState().uid === uid) {
      let brandKit: BrandKit | null = null
      try {
        brandKit = brandOf(
          JSON.parse(localStorage.getItem(brandKey(uid)) ?? 'null')
        )
      } catch {
        // Unreadable: no brand kit, as the store reads it.
      }
      useBearDrawStore.setState({ brandKit })
    }
    void settleBrand(uid)
  }
  window.addEventListener('storage', onStorage)
  // Some Safari versions have no requestIdleCallback.
  const idle = typeof window.requestIdleCallback === 'function'
  const timer = idle
    ? window.requestIdleCallback(() => void settleBrand(uid), {
        timeout: 10_000,
      })
    : window.setTimeout(() => void settleBrand(uid), 3000)
  return () => {
    window.removeEventListener('storage', onStorage)
    if (idle) window.cancelIdleCallback(timer)
    else window.clearTimeout(timer)
  }
}

/**
 * Where the brand kit is edited (L-18): the active kit's page in 我的素材,
 * or its brand kits when none is active.
 */
export function brandPageHref(uid: number | null): string {
  let active: unknown = null
  try {
    if (uid != null) {
      const notes = JSON.parse(localStorage.getItem(notesKey(uid)) ?? 'null')
      active = (notes as { activeBrand?: unknown } | null)?.activeBrand
    }
  } catch {
    // Unreadable notes: the list, which reads them again.
  }
  const search = new URLSearchParams(
    typeof active === 'string' && active
      ? { view: 'assets', kit: active }
      : { view: 'assets', tab: 'brand' }
  )
  return `/draw?${search}`
}

/** Opens the brand kit in a new tab; this tab hears of its saves (watchBrand). */
export function openBrandPage(): void {
  window.open(
    brandPageHref(useBearDrawStore.getState().uid),
    '_blank',
    'noopener'
  )
}

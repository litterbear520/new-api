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
import { useQuery } from '@tanstack/react-query'

import type {
  ApiResponse,
  BillingHistoryResponse,
  TopupRecord,
} from '@/features/wallet/types'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import { TOPUP_HISTORY_URL, walletKeys } from '../constants'
import { uniqueById } from '../lib/topups'

/** pay-bridge's largest page */
const PAGE_SIZE = 100
/**
 * Pages read at most. pay-bridge re-reads all of the user's orders for every
 * page (three New API calls for up to 100 orders, more beyond), all under one
 * shared rate limit; the most orders anyone here has is a dozen.
 */
const MAX_PAGES = 5

/** One page of all the user's orders, newest first */
async function getTopupsPage(
  page: number
): Promise<ApiResponse<BillingHistoryResponse>> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: PAGE_SIZE.toString(),
  })
  const res = await api.get(`${TOPUP_HISTORY_URL}?${params.toString()}`)
  return res.data
}

export interface AllTopups {
  /** Newest first, up to MAX_PAGES × PAGE_SIZE */
  items: TopupRecord[]
  /** All the user's orders, read or not */
  total: number
}

/**
 * All of the user's orders, read once for 累计充值 and 充值记录 alike, so the
 * two never disagree. Filtering and "Show more" happen in the browser.
 */
export function useAllTopups() {
  return useQuery({
    queryKey: [...walletKeys.history, 'all'],
    queryFn: async (): Promise<AllTopups> => {
      const items: TopupRecord[] = []
      let total = 0
      for (let page = 1; page <= MAX_PAGES; page++) {
        const res = requireServerSuccess(await getTopupsPage(page))
        const got = res.data?.items ?? []
        total = res.data?.total ?? 0
        items.push(...got)
        if (got.length < PAGE_SIZE || items.length >= total) break
      }
      return { items: uniqueById(items), total }
    },
    staleTime: 30 * 1000,
  })
}

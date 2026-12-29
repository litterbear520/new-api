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

import { loadWrapped, wrappedKey, type WrappedState } from './api'
import { noteAnswer } from './offer'

/**
 * One account's year in review, shared by the page, the dialog and the
 * sidebar row: one request answers all three.
 */
export function useWrapped(
  uid: number | undefined,
  enabled = true,
  /** /wrapped itself: a 401 goes the app's usual way (see loadWrapped) */
  signIn = false
) {
  return useQuery<WrappedState>({
    queryKey: wrappedKey(uid ?? 0),
    queryFn: async () => {
      const state = await loadWrapped({ signIn })
      if (uid) noteAnswer(uid, state, Date.now())
      return state
    },
    enabled: enabled && !!uid,
    staleTime: 60_000,
    gcTime: Infinity,
    retry: 1,
    meta: { errorToast: false },
  })
}

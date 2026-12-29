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
import { useRouter } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'

/** The history entry the open reward overlay adds (see useRewardHistory) */
const REWARD_MARK = 'wrappedReward'

/**
 * The reward overlay as a step of the browser's history: opening it adds an
 * entry, so Back (or the phone's back gesture) closes it instead of leaving
 * /wrapped; closing it goes back over that entry. Reopening adds no second
 * one while the first is there.
 */
export function useRewardHistory() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const marked = useCallback(
    () =>
      !!(router.history.location.state as unknown as Record<string, unknown>)[
        REWARD_MARK
      ],
    [router]
  )
  useEffect(() => {
    // a reload keeps the browser's state: an entry marked open is unmarked
    if (marked()) {
      const { href, state } = router.history.location
      router.history.replace(href, { ...state, [REWARD_MARK]: false })
    }
    return router.history.subscribe(() => setOpen(marked()))
  }, [router, marked])
  const show = useCallback(() => {
    if (!marked()) {
      const { href, state } = router.history.location
      router.history.push(href, { ...state, [REWARD_MARK]: true })
    }
    setOpen(true)
  }, [router, marked])
  const hide = useCallback(() => {
    if (marked()) router.history.back()
    else setOpen(false)
  }, [router, marked])
  return [open, show, hide] as const
}

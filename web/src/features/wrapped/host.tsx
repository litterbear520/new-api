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
import { useRouterState } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { EntryDialog } from './components/entry-dialog'
import { markShown, shouldAutoOpen, wasShown } from './offer'
import { useWrapped } from './use-wrapped'

import './wrapped.css'

/** Opens the year in review's dialog by itself, once per tab and account */
export function WrappedHost(props: { uid: number }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { data } = useWrapped(props.uid)
  const [open, setOpen] = useState(false)
  // once opened, the dialog stays mounted so it can animate out
  const [used, setUsed] = useState(false)
  // where the focus was when it opened: it goes back there on close
  const [opener, setOpener] = useState<Element | null>(null)

  useEffect(() => {
    if (open) return
    const due = shouldAutoOpen({
      state: data,
      now: Date.now(),
      pathname,
      shown: wasShown(props.uid),
    })
    if (!due) return
    let timer = 0
    const offer = () => {
      // never on top of another dialog: look again in a moment
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) {
        timer = window.setTimeout(offer, 2000)
        return
      }
      markShown(props.uid)
      setOpener(document.activeElement)
      setUsed(true)
      setOpen(true)
    }
    timer = window.setTimeout(offer, 700)
    return () => window.clearTimeout(timer)
  }, [data, open, pathname, props.uid])

  if (!used) return null
  return <EntryDialog open={open} onOpenChange={setOpen} returnFocus={opener} />
}

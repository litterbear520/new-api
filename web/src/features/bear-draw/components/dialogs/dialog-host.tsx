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
import { lazy, Suspense, useState } from 'react'

import { closeDialog, type DialogKind, useDialogStore } from './dialog-store'

// each loads the first time it is opened, not with the page
const ImportSkillDialog = lazy(() =>
  import('./import-skill-dialog').then((m) => ({
    default: m.ImportSkillDialog,
  }))
)
const NewSkillDialog = lazy(() =>
  import('./new-skill-dialog').then((m) => ({ default: m.NewSkillDialog }))
)
const CreditsDialog = lazy(() =>
  import('./credits-dialog').then((m) => ({ default: m.CreditsDialog }))
)

const onOpenChange = (open: boolean) => {
  if (!open) closeDialog()
}

/** Renders whichever page dialog openDialog() asked for. Mount once. */
export function DialogHost() {
  const kind = useDialogStore((s) => s.kind)
  const seed = useDialogStore((s) => s.seed)
  const serial = useDialogStore((s) => s.serial)
  // once opened, a dialog stays mounted, so it can fade out when closed
  const [used, setUsed] = useState<readonly DialogKind[]>([])
  if (kind && !used.includes(kind)) setUsed([...used, kind])
  return (
    <>
      {used.includes('import-skill') && (
        <Suspense fallback={null}>
          <ImportSkillDialog
            open={kind === 'import-skill'}
            onOpenChange={onOpenChange}
          />
        </Suspense>
      )}
      {used.includes('new-skill') && (
        <Suspense fallback={null}>
          <NewSkillDialog
            key={serial}
            open={kind === 'new-skill'}
            seed={seed}
            onOpenChange={onOpenChange}
          />
        </Suspense>
      )}
      {used.includes('credits') && (
        <Suspense fallback={null}>
          <CreditsDialog
            open={kind === 'credits'}
            onOpenChange={onOpenChange}
          />
        </Suspense>
      )}
    </>
  )
}

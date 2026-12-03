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
import { t } from 'i18next'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { setActiveBrand } from '../../lib/assets/brand-sync'
import { shownName } from '../../lib/assets/derive'
import type { Kit } from '../../lib/assets/types'
import { storeFailedText } from '../../lib/attachments'

/*
 * 启用 / 停用 of a brand kit, the same on its card and on its page: the
 * planner uses one brand kit at most.
 */

/** Makes `kit` the brand kit in use (on) or leaves none in use (off), and says so. */
async function switchBrand(uid: number, kit: Kit, on: boolean) {
  try {
    await setActiveBrand(uid, on ? kit.id : null)
    // As the old brand dialog's 保存 did: this tab's messages use it now.
    if (on) useBearDrawStore.getState().setPrefs({ brand: true })
    toast(
      on
        ? t('“{{name}}” is now the brand kit in use', { name: shownName(kit) })
        : t('No brand kit is in use')
    )
  } catch (error) {
    toast.error(t(storeFailedText(error)))
  }
}

/** 启用 when `active` is false, 停用 when it is true; `onSwitched` reads the library again. */
export function BrandSwitch(props: {
  uid: number
  kit: Kit
  active: boolean
  onSwitched: () => Promise<void>
}) {
  const { t } = useTranslation()
  const name = shownName(props.kit)
  return (
    <Button
      type='button'
      variant='ghost'
      size='sm'
      className='bd-as-use'
      aria-label={
        props.active
          ? t('Stop using “{{name}}”', { name })
          : t('Use “{{name}}” as the brand kit', { name })
      }
      onClick={() =>
        void switchBrand(props.uid, props.kit, !props.active).then(
          props.onSwitched
        )
      }
    >
      {props.active ? t('Stop using') : t('Make active')}
    </Button>
  )
}

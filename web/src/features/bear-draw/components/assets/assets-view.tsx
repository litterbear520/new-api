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
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { SaveSheet } from '../canvas/save-sheet'
import { AssetsList } from './assets-list'
import { KitEditor } from './kit-editor'
import { useLibrary } from './use-library'

// only 我的素材 needs these: they load with its chunk
import '../../css/assets.css'

/*
 * 我的素材 (/draw?view=assets): the list (&tab=) or one kit's page (&kit=).
 * Its own chunk, with its styles: the home page and the canvas carry only
 * the brand kit check (lib/assets/brand-watch.ts).
 */

function Assets(props: { uid: number; tab?: string; kitId?: string }) {
  const { t } = useTranslation()
  const { library, failed, reload } = useLibrary(props.uid)
  let view
  if (!library) {
    view = failed ? (
      <EmptyState
        title={t('My assets could not be read in this browser')}
        description={t(
          'Check that this is not a private window, then try again.'
        )}
        action={
          <Button type='button' onClick={() => void reload()}>
            {t('Reload')}
          </Button>
        }
      />
    ) : (
      <LoadingState className='bd-loading' />
    )
  } else if (props.kitId) {
    view = (
      <KitEditor
        key={props.kitId}
        uid={props.uid}
        kitId={props.kitId}
        library={library}
        reload={reload}
      />
    )
  } else {
    view = (
      <AssetsList
        uid={props.uid}
        tab={props.tab}
        library={library}
        reload={reload}
      />
    )
  }
  return (
    <div className='bd-lib bd-as'>
      <div className='bd-lib-in'>{view}</div>
      <SaveSheet />
    </div>
  )
}

export function AssetsView(props: { tab?: string; kitId?: string }) {
  const uid = useBearDrawStore((s) => s.uid)
  if (uid == null) return <LoadingState className='bd-loading' />
  return <Assets key={uid} uid={uid} tab={props.tab} kitId={props.kitId} />
}

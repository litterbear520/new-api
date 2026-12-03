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
import { Link, useNavigate } from '@tanstack/react-router'
import { BookOpen, ChevronLeft, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useImageUrl } from '@/features/draw/hooks/use-image-url'
import { toIntlLocale } from '@/i18n/languages'
import { newId } from '@/stores/bear-draw-store'

import { setActiveBrand } from '../../lib/assets/brand-sync'
import { coverOf, shownName } from '../../lib/assets/derive'
import { createKit, deleteKit, newKit } from '../../lib/assets/kits'
import type { Kit, KitKind, LibraryFile } from '../../lib/assets/types'
import { storeFailedText } from '../../lib/attachments'
import { BrandSwitch } from './brand-switch'
import { FileList } from './file-list'
import { KIT_KINDS, kindOf, kindTexts } from './kinds'
import type { Library } from './use-library'

/*
 * 我的素材 (L-01 to L-05): four tabs, the kits of one kind as cards, 新建,
 * 删除 with one confirm. A brand kit's card says whether the planner uses
 * it and switches that. Under 自定义, 已上传和生成的文件.
 */

type KitCardProps = {
  uid: number
  kit: Kit
  files: LibraryFile[]
  /** Brand kits only: whether it is the one in use. */
  active?: boolean
  onOpen: () => void
  onDelete: () => void
  /** Brand kits only: after 启用 or 停用. */
  onSwitched?: () => Promise<void>
}

function KitCard(props: KitCardProps) {
  const { t, i18n } = useTranslation()
  const cover = coverOf(props.kit, props.files)
  const url = useImageUrl(cover?.id, 'thumb')
  const name = shownName(props.kit)
  const Icon = kindTexts(t)[props.kit.kind].icon
  return (
    <article
      className='bd-as-card'
      data-kit={props.kit.id}
      data-active={props.active ? '' : undefined}
    >
      <button type='button' className='bd-as-open' onClick={props.onOpen}>
        <span className='bd-as-cover'>
          {url ? <img src={url} alt='' /> : <Icon aria-hidden='true' />}
          {props.active && <span className='bd-as-badge'>{t('In use')}</span>}
        </span>
        <strong className='bd-as-cname'>{name}</strong>
      </button>
      <div className='bd-as-crow'>
        <small className='bd-num'>
          {new Date(props.kit.updatedAt).toLocaleDateString(
            toIntlLocale(i18n.language)
          )}
        </small>
        {props.onSwitched && (
          <BrandSwitch
            uid={props.uid}
            kit={props.kit}
            active={props.active ?? false}
            onSwitched={props.onSwitched}
          />
        )}
        <button
          type='button'
          className='bd-as-del'
          aria-label={t('Delete “{{name}}”', { name })}
          title={t('Delete')}
          onClick={props.onDelete}
        >
          <Trash2 aria-hidden='true' />
        </button>
      </div>
    </article>
  )
}

export function AssetsList(props: {
  uid: number
  tab?: string
  library: Library
  reload: () => Promise<void>
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [toDelete, setToDelete] = useState<Kit | null>(null)
  const kind = kindOf(props.tab)
  const texts = kindTexts(t)
  const { library, uid } = props
  const kits = library.kits.filter((r) => r.kit.kind === kind)
  const { reload } = props

  // Back from a kit's page: what it saved (this tab's saves are not announced to itself).
  useEffect(() => {
    void reload()
  }, [reload])

  const showTab = (next: KitKind) =>
    void navigate({
      to: '/draw',
      search: { view: 'assets', tab: next },
      replace: true,
    })
  const open = (id: string) =>
    void navigate({ to: '/draw', search: { view: 'assets', kit: id } })

  /** 新建 (L-03): an empty kit of this tab's kind; the first brand kit is the one in use. */
  const create = async () => {
    const kit = newKit(kind, newId('k'), Date.now())
    try {
      await createKit(uid, kit)
      if (kind === 'brand' && !library.activeBrand) {
        await setActiveBrand(uid, kit.id)
      }
    } catch (error) {
      toast.error(t(storeFailedText(error)))
      return
    }
    // The kit's page reads the brand kit in use from the library: read it again first.
    await props.reload()
    open(kit.id)
  }

  const remove = async (kit: Kit) => {
    try {
      await deleteKit(uid, kit.id)
      if (library.activeBrand === kit.id) await setActiveBrand(uid, null)
      toast(t('Deleted “{{name}}”', { name: shownName(kit) }))
    } catch (error) {
      toast.error(t(storeFailedText(error)))
    }
    await props.reload()
  }

  const newButton = (
    <Button type='button' className='bd-btn-ink' onClick={() => void create()}>
      <Plus aria-hidden='true' />
      {t('New asset')}
    </Button>
  )

  return (
    <div className='bd-as-list'>
      <header className='bd-lib-hd'>
        <div>
          <Link to='/draw' search={{}} className='bd-back'>
            <ChevronLeft aria-hidden='true' />
            {t('Draw pictures')}
          </Link>
          <h1>{t('My assets')}</h1>
        </div>
        <div className='bd-lib-act'>
          <Link
            to='/draw'
            search={{ view: 'skills' }}
            className='bd-link bd-lib-link'
          >
            <BookOpen aria-hidden='true' />
            {t('Skills')}
          </Link>
        </div>
      </header>
      <Tabs
        value={kind}
        onValueChange={(v) => showTab(kindOf(String(v)))}
        className='bd-lib-tabsroot'
      >
        <div className='bd-lib-bar'>
          <TabsList variant='line' className='bd-tabs bd-lib-tabs'>
            {KIT_KINDS.map((k) => (
              <TabsTrigger key={k} value={k} className='bd-tab'>
                {texts[k].tab}
              </TabsTrigger>
            ))}
          </TabsList>
          {/* An empty tab offers 新建 in its middle only. */}
          {kits.length > 0 && <div className='bd-as-new'>{newButton}</div>}
        </div>
        <TabsContent value={kind} className='bd-tabpanel'>
          {kits.length ? (
            <div className='bd-as-grid'>
              {kits.map(({ kit }) => (
                <KitCard
                  key={kit.id}
                  uid={uid}
                  kit={kit}
                  files={library.files}
                  active={
                    kind === 'brand'
                      ? library.activeBrand === kit.id
                      : undefined
                  }
                  onOpen={() => open(kit.id)}
                  onDelete={() => setToDelete(kit)}
                  onSwitched={kind === 'brand' ? props.reload : undefined}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              className='bd-empty'
              icon={texts[kind].icon}
              title={texts[kind].emptyTitle}
              description={texts[kind].emptyText}
              action={newButton}
            />
          )}
          {kind === 'custom' && (
            <FileList uid={uid} library={library} reload={props.reload} />
          )}
        </TabsContent>
      </Tabs>
      <ConfirmDialog
        open={toDelete != null}
        onOpenChange={(o) => {
          if (!o) setToDelete(null)
        }}
        title={t('Delete “{{name}}”?', {
          name: toDelete ? shownName(toDelete) : '',
        })}
        desc={t(
          'Its files stay here, under Uploaded and generated files in Custom.'
        )}
        confirmText={t('Delete')}
        destructive
        handleConfirm={() => {
          if (toDelete) void remove(toDelete)
          setToDelete(null)
        }}
      />
    </div>
  )
}

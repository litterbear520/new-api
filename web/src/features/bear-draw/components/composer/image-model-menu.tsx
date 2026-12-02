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
import { ChevronDown, Image as ImageIcon } from 'lucide-react'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tip } from '@/features/draw/components/tip'
import { useMoney } from '@/features/draw/hooks/use-money'

import type { ImageModelOption } from '../../hooks/use-env'
import { estimatePicture } from '../../lib/engine'
import { autoImageModel, type ImageModelPick } from '../../lib/image-model'
import { ModelIcon } from '../model-icon'

/** The radio value of 自动 (no image model has this id). */
const AUTO = 'auto'

function Row(props: { id: string; name: string; note?: string; tag?: string }) {
  const { t } = useTranslation()
  const money = useMoney()
  const usd = estimatePicture(props.id, {
    edit: false,
    refs: 0,
    transparent: false,
  })
  return (
    <DropdownMenuRadioItem
      value={props.id}
      className='bd-mi bd-mi-radio'
      closeOnClick
    >
      <ModelIcon model={props.id} size={18} />
      <span className='bd-mi-main'>
        <span className='bd-mi-name'>
          {props.name}
          {props.tag && <em className='bd-tag'>{props.tag}</em>}
        </span>
        {props.note && <span className='bd-mi-desc'>{props.note}</span>}
      </span>
      {usd != null && (
        <span className='bd-mi-right'>
          {t('≈{{cost}} each', { cost: money.cost(usd) })}
        </span>
      )}
    </DropdownMenuRadioItem>
  )
}

/**
 * 出图模型 next to the ratio: 自动 first, then the models this account
 * has. A picked model is the only one the next messages draw with.
 */
export function ImageModelMenu(props: {
  models: ImageModelOption[]
  pick: ImageModelPick
  onPick: (pick: ImageModelPick) => void
  /** Where the focus goes when the menu closes (the textarea). */
  finalFocus: RefObject<HTMLTextAreaElement | null>
}) {
  const { t } = useTranslation()
  const picked = props.models.find((m) => m.id === props.pick)
  const auto = autoImageModel(props.models.map((m) => m.id))
  const autoName = props.models.find((m) => m.id === auto)?.name ?? auto
  const label = picked
    ? t('Image model: {{name}}', { name: picked.name })
    : t('Image model: {{name}}', { name: t('Auto') })
  return (
    <DropdownMenu>
      <Tip label={t('Image model')}>
        <DropdownMenuTrigger
          render={
            <button
              type='button'
              className='bd-chip bd-model-chip'
              data-set={picked ? '' : undefined}
              aria-label={label}
            >
              <ImageIcon aria-hidden='true' />
              {picked ? <b>{picked.short}</b> : <span>{t('Image model')}</span>}
              <ChevronDown className='bd-chev' aria-hidden='true' />
            </button>
          }
        />
      </Tip>
      <DropdownMenuContent
        side='top'
        align='start'
        sideOffset={8}
        finalFocus={props.finalFocus}
        className='bd-pop bd-menu w-[min(360px,calc(100vw-24px))]'
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className='bd-menu-h'>
            {t('Image model')}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={props.pick ?? AUTO}
            onValueChange={(v) => props.onPick(v === AUTO ? null : String(v))}
          >
            <DropdownMenuRadioItem
              value={AUTO}
              className='bd-mi bd-mi-radio'
              closeOnClick
            >
              <span className='bd-mi-main'>
                <span className='bd-mi-name'>{t('Auto')}</span>
                <span className='bd-mi-desc'>
                  {t('Default · {{name}}', { name: autoName })}
                </span>
              </span>
            </DropdownMenuRadioItem>
            {props.models.map((m) => (
              <Row
                key={m.id}
                id={m.id}
                name={m.name}
                note={m.note && t(m.note)}
                tag={m.tag === 'recommended' ? t('Recommended') : undefined}
              />
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <p className='bd-menu-note'>
          {t(
            'Only the model you pick is used. If it cannot draw a picture, that picture fails and is not charged.'
          )}
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

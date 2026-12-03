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
import {
  Archive,
  Columns2,
  CornerDownRight,
  Download,
  Palette,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useMoney } from '@/features/draw/hooks/use-money'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { frame, imagesIn, packableSets } from '../../lib/canvas-model'
import type { Part } from '../../types'
import { duration } from './format'
import { usePartActions } from './part-actions'

type ResultPartData = Extract<Part, { type: 'result' }>

/**
 * The end of a set: 「画好了 4 张，1 张没画成（没扣钱）」 with the total and
 * the time, 在画布里打开 / 打包下载, and up to three ↳ ideas for what next.
 */
export function ResultPart(props: { part: ResultPartData }) {
  const { t } = useTranslation()
  const money = useMoney()
  const actions = usePartActions()
  const r = props.part
  const bits: string[] = []
  if (r.done) bits.push(t('{{count}} done', { count: r.done }))
  if (r.failed) {
    bits.push(t('{{count}} not drawn (not charged)', { count: r.failed }))
  }
  if (r.stopped) {
    bits.push(t('{{count}} stopped (not charged)', { count: r.stopped }))
  }
  const groupId = r.groupId
  // Follows the canvas: the button goes when either picture does.
  const pairKey = useBearDrawStore(() => {
    const pair = groupId && r.done > 0 ? actions.editedPair(groupId) : null
    return pair ? `${pair.from} ${pair.to}` : ''
  })
  // pictures deleted on the canvas since no longer count
  const ready = useBearDrawStore((s) => {
    if (!groupId) return 0
    for (const p of s.projects) {
      if (frame(p.scene, groupId)) {
        return imagesIn(p.scene, groupId).filter((n) => n.status === 'ready')
          .length
      }
    }
    return 0
  })
  // what 下载 packs: the finished pictures shown (hidden ones stay out)
  const packs = useBearDrawStore((s) => {
    if (!groupId) return 0
    for (const p of s.projects) {
      if (frame(p.scene, groupId)) {
        return packableSets(p.scene).get(groupId)?.length ?? 0
      }
    }
    return 0
  })
  const [from, to] = pairKey.split(' ')
  const pair = pairKey ? { from, to } : null
  return (
    <div className='bd-res'>
      <div className='bd-res-l'>
        <b>{bits.join(t(', '))}</b>
        <span className='bd-muted bd-num'>
          {t('{{cost}} in total · took {{time}}', {
            cost: money.cost(r.cost),
            time: duration(r.secs, t),
          })}
        </span>
      </div>
      {groupId && ready > 0 && (
        <div className='bd-res-a'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='bd-cb bd-cb-line'
            onClick={() => actions.openCanvas([groupId])}
          >
            <Palette aria-hidden='true' />
            {t('Open on the canvas')}
          </Button>
          {pair && (
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='bd-cb bd-cb-ghost'
              onClick={() => actions.compare(pair.from, pair.to)}
            >
              <Columns2 aria-hidden='true' />
              {t('Compare with original')}
            </Button>
          )}
          {packs > 0 && (
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='bd-cb bd-cb-ghost'
              disabled={actions.exporting != null}
              onClick={() => actions.exportGroup(groupId)}
            >
              {packs > 1 ? (
                <Archive aria-hidden='true' />
              ) : (
                <Download aria-hidden='true' />
              )}
              {packs > 1 ? t('Download as a zip') : t('Download')}
            </Button>
          )}
        </div>
      )}
      {r.suggestions.length > 0 && (
        <div className='bd-sugs'>
          {r.suggestions.slice(0, 3).map((s) => (
            <button
              key={s}
              type='button'
              className='bd-sug'
              onClick={() => actions.setComposerText(s)}
            >
              <CornerDownRight aria-hidden='true' />
              <span>{s}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

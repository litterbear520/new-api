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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { money } from '@/features/bear-overview/lib/money'
import { toIntlLocale } from '@/i18n/languages'
import { cn } from '@/lib/utils'

import { useAllTopups } from '../hooks/use-all-topups'
import { monthDay } from '../lib/format'
import type { Pack } from '../lib/packs'
import { yuan } from '../lib/rules'
import { paidTotal } from '../lib/topups'

function Figure(props: {
  label: string
  value: ReactNode
  sub?: ReactNode
  loading?: boolean
  tone?: 'low'
  /** Keep the line under the figure on phones too */
  subOnPhones?: boolean
}) {
  return (
    <div className='min-w-0 border-s px-3 py-3 first:border-s-0 sm:px-5 sm:py-4'>
      <div className='text-muted-foreground truncate text-xs sm:text-sm'>
        {props.label}
      </div>
      <div
        className={cn(
          'mt-1 truncate text-lg font-semibold tabular-nums sm:text-2xl',
          props.tone === 'low' && 'text-destructive'
        )}
      >
        {props.loading ? (
          <Skeleton className='h-6 w-20 sm:h-8 sm:w-28' />
        ) : (
          props.value
        )}
      </div>
      <div
        className={cn(
          'text-muted-foreground mt-0.5 min-h-4 text-xs',
          !props.subOnPhones && 'max-sm:hidden'
        )}
      >
        {props.sub}
      </div>
    </div>
  )
}

/** 可用额度 · 限时额度 · 累计充值 */
export function WalletStats(props: {
  total: number | null
  low: boolean
  /** What to say under a low balance (the overview's runway line) */
  runway: ReactNode
  held: number
  packs: Pack[]
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const topups = useAllTopups()
  const paid = topups.data ? paidTotal(topups.data.items) : null

  let totalSub: ReactNode = null
  if (props.low) totalSub = props.runway
  else if (props.held > 0) {
    totalSub = t('Includes {{amount}} with an expiry date', {
      amount: money(props.held, locale),
    })
  }
  const soonest = props.packs[0]

  let paidSub: ReactNode = null
  if (topups.data && paid) {
    paidSub =
      topups.data.total > topups.data.items.length
        ? t('Latest {{count}} orders only', {
            count: topups.data.items.length,
          })
        : t('Paid top-ups: {{count}}', { count: paid.count })
  } else if (topups.isError) {
    paidSub = (
      <span className='inline-flex items-center gap-1.5'>
        {t('Failed to load')}
        <Button
          variant='link'
          size='xs'
          className='h-auto p-0'
          disabled={topups.isFetching}
          onClick={() => void topups.refetch()}
        >
          {t('Retry')}
        </Button>
      </span>
    )
  }

  return (
    <section
      aria-label={t('Wallet')}
      className='bg-card grid grid-cols-3 overflow-hidden rounded-lg border'
    >
      <Figure
        label={t('Available credit')}
        value={props.total === null ? null : money(props.total, locale)}
        loading={props.total === null}
        sub={totalSub}
        tone={props.low ? 'low' : undefined}
      />
      <Figure
        label={t('Credit with an expiry date')}
        value={money(props.held, locale)}
        subOnPhones={!!soonest}
        sub={
          soonest
            ? t('{{amount}} expires on {{date}}', {
                amount: money(soonest.left, locale),
                date: monthDay(soonest.endsAt, locale),
              })
            : t('Top-up bonuses land here')
        }
      />
      <Figure
        label={t('Total topped up')}
        value={paid ? yuan(paid.paid, locale) : '–'}
        loading={topups.isPending}
        sub={paidSub}
      />
    </section>
  )
}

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
import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { ErrorState } from '@/components/error-state'
import { StatusBadge, type StatusVariant } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

import '@/features/bear-overview/bear-overview.css'
import { Segmented } from '@/features/bear-overview/components/segmented'
import type { PaymentMethod, TopupRecord } from '@/features/wallet/types'
import { toIntlLocale } from '@/i18n/languages'
import { cn } from '@/lib/utils'

import { HISTORY_PAGE_SIZE, walletKeys } from '../constants'
import { useAllTopups } from '../hooks/use-all-topups'
import { orderTime, usd } from '../lib/format'
import type { Pack } from '../lib/packs'
import { yuan } from '../lib/rules'
import { filterOrders, type OrderFilter } from '../lib/topups'
import { PacksList } from './packs-list'

const SKELETON_ROWS = ['w-24', 'w-32', 'w-20'] as const

function StatusCell(props: { status: TopupRecord['status'] }) {
  const { t } = useTranslation()
  let label = t('Closed')
  let variant: StatusVariant = 'neutral'
  if (props.status === 'success') {
    label = t('Credited')
    variant = 'success'
  } else if (props.status === 'pending') {
    label = t('Not paid')
    variant = 'warning'
  }
  return (
    <StatusBadge
      label={label}
      variant={variant}
      size='sm'
      copyable={false}
      className='text-xs!'
    />
  )
}

/**
 * 充值记录: packs with an expiry date, then the orders newest first, with the
 * order number to quote when asking for help.
 */
export function HistoryPanel(props: {
  methods: PaymentMethod[]
  isAdmin: boolean
  packs: Pack[]
  nowSeconds: number
  /** Scroll here once loaded (older links to the history tab) */
  focus?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const sectionRef = useRef<HTMLElement>(null)
  const topups = useAllTopups()
  const [filter, setFilter] = useState<OrderFilter>('all')
  const [shown, setShown] = useState(HISTORY_PAGE_SIZE)
  const pick = (next: OrderFilter) => {
    setFilter(next)
    setShown(HISTORY_PAGE_SIZE)
  }
  const methodName = (type: string) => {
    const listed = props.methods.find((item) => item.type === type)?.name
    if (listed) return listed
    if (type === 'alipay') return t('Alipay')
    if (type === 'wxpay') return t('WeChat Pay')
    return type
  }

  const orders = topups.data?.items ?? []
  const matching = filterOrders(orders, filter)
  const items = matching.slice(0, shown)
  const truncated = Boolean(topups.data && topups.data.total > orders.length)

  useEffect(() => {
    if (props.focus && !topups.isPending) {
      sectionRef.current?.scrollIntoView({ block: 'start' })
    }
  }, [props.focus, topups.isPending])

  let body
  if (topups.isPending) {
    body = SKELETON_ROWS.map((width) => (
      <TableRow key={width} className='hover:bg-transparent'>
        <TableCell className='ps-4 sm:ps-5'>
          <Skeleton className={`h-4 ${width}`} />
        </TableCell>
        <TableCell colSpan={5}>
          <Skeleton className='ms-auto h-4 w-40' />
        </TableCell>
      </TableRow>
    ))
  } else if (topups.isError && !topups.data) {
    body = (
      <TableRow className='hover:bg-transparent'>
        <TableCell colSpan={6} className='p-0 whitespace-normal'>
          <ErrorState
            title={t('Failed to load')}
            // 累计充值 reads the same orders; this retries both.
            onRetry={() =>
              void queryClient.invalidateQueries({
                queryKey: walletKeys.history,
              })
            }
            className='min-h-0 py-10'
          />
        </TableCell>
      </TableRow>
    )
  } else if (!items.length) {
    body = (
      <TableRow className='hover:bg-transparent'>
        <TableCell
          colSpan={6}
          className='text-muted-foreground py-10 text-center'
        >
          {orders.length
            ? t('No orders with this status.')
            : t('No top-ups yet.')}
        </TableCell>
      </TableRow>
    )
  } else {
    body = items.map((record) => (
      <TableRow key={record.id} className='hover:bg-transparent'>
        <TableCell className='ps-4 tabular-nums sm:ps-5'>
          {orderTime(record.create_time, locale)}
          {/* Phones have no room for the column, so the number sits here */}
          <div className='flex items-center gap-0.5 sm:hidden'>
            <code className='bw-trade max-w-32' title={record.trade_no}>
              {record.trade_no}
            </code>
            <CopyButton
              value={record.trade_no}
              className='size-6'
              iconClassName='size-3'
              aria-label={`${t('Copy order number')}: ${record.trade_no}`}
            />
          </div>
        </TableCell>
        <TableCell className='max-sm:hidden'>
          <code className='bw-trade max-w-56' title={record.trade_no}>
            {record.trade_no}
          </code>
        </TableCell>
        <TableCell className='text-right tabular-nums'>
          {yuan(record.money, locale)}
        </TableCell>
        <TableCell className='text-right tabular-nums'>
          {record.status === 'success' ? (
            `+${usd(record.amount, locale)}`
          ) : (
            <span className='text-muted-foreground'>–</span>
          )}
        </TableCell>
        <TableCell className='text-muted-foreground max-md:hidden'>
          {methodName(record.payment_method)}
        </TableCell>
        <TableCell className='pe-4 text-right sm:pe-5'>
          <StatusCell status={record.status} />
        </TableCell>
      </TableRow>
    ))
  }

  return (
    <section
      ref={sectionRef}
      id='bw-history'
      aria-labelledby='bw-history-h'
      className='bg-card scroll-mt-4 overflow-hidden rounded-lg border'
    >
      <div className='flex flex-wrap items-center gap-2 border-b px-4 py-2.5 sm:px-5'>
        <h2 id='bw-history-h' className='text-sm font-medium'>
          {t('Top-up history')}
        </h2>
        {orders.length > 0 && (
          <Segmented
            label={t('Order status')}
            value={filter}
            options={[
              { value: 'all', label: t('All') },
              { value: 'success', label: t('Credited') },
              { value: 'pending', label: t('Not paid') },
              { value: 'closed', label: t('Closed') },
            ]}
            onChange={pick}
            className='bo-vars ms-auto'
          />
        )}
        {props.isAdmin && (
          <Link
            to='/wallet/classic'
            className={cn(
              'text-muted-foreground hover:text-foreground text-xs hover:underline',
              !orders.length && 'ms-auto'
            )}
          >
            {t('Classic wallet: all users’ orders and admin tools')}
          </Link>
        )}
      </div>
      <PacksList packs={props.packs} nowSeconds={props.nowSeconds} />
      <Table className='[&_tbody>tr]:h-11'>
        <TableHeader>
          <TableRow className='hover:bg-transparent'>
            <TableHead className='ps-4 sm:ps-5'>{t('Time')}</TableHead>
            <TableHead className='max-sm:hidden'>{t('Order number')}</TableHead>
            <TableHead className='text-right'>{t('Payment amount')}</TableHead>
            <TableHead className='text-right'>{t('Credited amount')}</TableHead>
            <TableHead className='max-md:hidden'>
              {t('Payment method')}
            </TableHead>
            <TableHead className='pe-4 text-right sm:pe-5'>
              {t('Status')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{body}</TableBody>
      </Table>
      {matching.length > shown && (
        <div className='border-t px-4 py-2.5 text-center sm:px-5'>
          <Button
            variant='ghost'
            size='sm'
            onClick={() => setShown((count) => count + HISTORY_PAGE_SIZE)}
          >
            {t('Show more')}
          </Button>
        </div>
      )}
      {truncated && (
        <p className='text-muted-foreground border-t px-4 py-2.5 text-center text-xs sm:px-5'>
          {t('Latest {{count}} orders only', { count: orders.length })}
        </p>
      )}
    </section>
  )
}

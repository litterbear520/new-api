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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore, type AuthUser } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { BearWallet, type BearWalletProps } from '..'

const DOLLAR = 500000
const DAY = 86400
let client: QueryClient
let self: AuthUser
let subscriptions: Array<Record<string, unknown>>
let topups: Array<Record<string, unknown>>
let rulesOk: boolean
let plans: Array<Record<string, unknown>>
let topupInfo: Record<string, unknown>
let status: Record<string, unknown>
let historyFails: boolean
/** What pay-bridge answers GET /pay/wrapped with */
let wrapped: Record<string, unknown>
/** What New API answers POST /api/user/amount with */
let payMoney: (amount: number) => Promise<Record<string, unknown>>

const nowSec = () => Math.floor(Date.now() / 1000)

const RULES = {
  tiers: [
    { min: 10, rate: 0.03 },
    { min: 20, rate: 0.05 },
    { min: 50, rate: 0.08 },
    { min: 100, rate: 0.1 },
    { min: 300, rate: 0.15 },
    { min: 500, rate: 0.2 },
  ],
  bonus_days: 90,
  bonus_plan_id: 3,
  gift_plan_id: 4,
  first: null as null | Record<string, number>,
}

const PAID = {
  id: 1,
  user_id: 7,
  amount: 100,
  money: 10,
  trade_no: 'USR7NOold',
  payment_method: 'alipay',
  create_time: 1_790_000_000,
  complete_time: 1_790_000_030,
  status: 'success',
}

const GIFT = {
  id: 4,
  title: '新人礼包',
  price_amount: 9.9,
  currency: 'USD',
  duration_unit: 'day',
  duration_value: 30,
  quota_reset_period: 'never',
  enabled: true,
  sort_order: 0,
  max_purchase_per_user: 1,
  total_amount: 200 * DOLLAR,
}

function sub(over: Record<string, unknown>) {
  return {
    id: 1,
    user_id: 7,
    plan_id: 3,
    status: 'active',
    source: 'admin',
    start_time: nowSec() - DAY,
    end_time: nowSec() + 30 * DAY,
    amount_total: 50 * DOLLAR,
    amount_used: 0,
    ...over,
  }
}

const ok = (data: unknown) => ({ data: { success: true, data } })

beforeEach(() => {
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  subscriptions = []
  topups = [PAID]
  rulesOk = true
  plans = [{ plan: GIFT }]
  RULES.first = null
  historyFails = false
  wrapped = { wrapped: null }
  status = { price: 0.1 }
  topupInfo = {
    enable_online_topup: true,
    enable_stripe_topup: false,
    pay_methods: [
      { name: '支付宝', type: 'alipay', icon: 'SiAlipay' },
      { name: '微信', type: 'wxpay', icon: 'SiWechat' },
    ],
    min_topup: 1,
    stripe_min_topup: 0,
    amount_options: [],
    discount: {},
  }
  payMoney = async (amount) => ({
    message: 'success',
    data: (amount * 0.1).toFixed(2),
  })
  vi.spyOn(api, 'post').mockImplementation(async (url: string, body) => {
    const amount = Number((body as { amount: number }).amount)
    if (url === '/api/user/amount') return { data: await payMoney(amount) }
    if (url === '/api/user/pay') {
      return { data: { message: 'error', data: 'cashier offline' } }
    }
    throw new Error(`Unexpected wallet request: POST ${url}`)
  })
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input) === '/pay/rules' && rulesOk) {
      return new Response(JSON.stringify(RULES), { status: 200 })
    }
    throw new Error('offline')
  })
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/api/user/self') return ok(self)
    if (url === '/pay/wrapped') return { status: 200, data: wrapped }
    if (url === '/api/status') return ok(status)
    if (url === '/api/data/self' || url.startsWith('/api/data/self?')) {
      return ok([])
    }
    if (url === '/api/user/topup/info') return ok(topupInfo)
    if (url === '/api/subscription/self') {
      return ok({
        billing_preference: 'subscription_first',
        subscriptions: [],
        all_subscriptions: subscriptions.map((item) => ({
          subscription: item,
        })),
      })
    }
    if (url === '/api/subscription/plans') return ok(plans)
    // New API (the last 30 days) and pay-bridge (all orders) answer alike
    // here; a test that tells them apart overrides one.
    if (
      url.startsWith('/api/user/topup/self?') ||
      url.startsWith('/pay/topups?')
    ) {
      if (historyFails) return { data: { success: false, message: 'busy' } }
      // Paged like New API: page_size is capped at 100.
      const query = new URL(url, 'http://localhost').searchParams
      const size = Math.min(Number(query.get('page_size')) || 10, 100)
      const page = Math.max(1, Number(query.get('p')) || 1)
      return ok({
        items: topups.slice((page - 1) * size, page * size),
        total: topups.length,
      })
    }
    throw new Error(`Unexpected wallet request: ${url}`)
  })
})

afterEach(async () => {
  await i18next.changeLanguage('en')
  cleanup()
  client.clear()
  vi.restoreAllMocks()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
})

async function renderWallet(user: AuthUser, props: BearWalletProps = {}) {
  self = user
  useAuthStore.getState().auth.setUser(user)
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <BearWallet {...props} /> }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

const returning: AuthUser = {
  id: 7,
  username: 'bear',
  display_name: '小熊',
  role: 1,
  github_id: '123',
  quota: 216.44 * DOLLAR,
  used_quota: 40 * DOLLAR,
  request_count: 120,
}

/** Text that Trans splits across <b> tags, matched on the whole line */
function line(className: string, text: string) {
  return screen.findByText(
    (_, element) =>
      Boolean(element?.classList.contains(className)) &&
      element?.textContent === text
  )
}

describe('wallet', () => {
  it('shows the balance, the deals and the history, without tabs', async () => {
    RULES.first = { pay: 6, bonus: 40, days: 30, plan_id: 5 }
    subscriptions = [sub({})]
    await renderWallet(returning)

    const figures = screen.getByRole('region', { name: 'Wallet' })
    expect(await within(figures).findByText('$266.44')).toBeInTheDocument()
    expect(
      within(figures).getByText('Includes $50 with an expiry date')
    ).toBeInTheDocument()
    expect(await within(figures).findByText('¥10')).toBeInTheDocument()
    expect(within(figures).getByText('Paid top-ups: 1')).toBeInTheDocument()
    expect(within(figures).getByText('Total topped up')).toBeInTheDocument()

    const deals = await screen.findByRole('button', { name: /^Starter pack/ })
    expect(deals).toHaveTextContent(
      'Starter pack: pay ¥6, get $100, once per account'
    )
    expect(deals).toHaveTextContent('Single payments from ¥10 get 3–20% bonus')

    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    const history = screen.getByRole('region', { name: 'Top-up history' })
    // Once in its column, once under the time for phones
    expect(await within(history).findAllByText('USR7NOold')).toHaveLength(2)
    expect(within(history).getByText('+$100')).toBeInTheDocument()
    // The badge in the table; the status filter has a Credited button too
    expect(
      within(within(history).getByRole('table')).getByText('Credited')
    ).toBeInTheDocument()
    expect(within(history).getByText('Top-up bonus')).toBeInTheDocument()

    // the deals line opens the top-up dialog
    fireEvent.click(deals)
    expect(
      await screen.findByRole('dialog', { name: 'Top up' })
    ).toBeInTheDocument()
  })

  it('counts and lists orders older than 30 days, which New API hides', async () => {
    const reply = vi.mocked(api.get).getMockImplementation()
    if (!reply) throw new Error('api.get is not mocked')
    vi.mocked(api.get).mockImplementation(async (url, config) => {
      if (url.startsWith('/api/user/topup/self?')) {
        return ok({ items: [], total: 0 })
      }
      return reply(url, config)
    })
    topups = [PAID, { ...PAID, id: 2, trade_no: 'USR7NOolder', money: 50 }]
    await renderWallet(returning)
    const history = screen.getByRole('region', { name: 'Top-up history' })
    expect(await within(history).findAllByText('USR7NOold')).toHaveLength(2)
    expect(
      within(history).queryByText('No top-ups yet.')
    ).not.toBeInTheDocument()
    const figures = screen.getByRole('region', { name: 'Wallet' })
    expect(await within(figures).findByText('¥60')).toBeInTheDocument()
    expect(within(figures).getByText('Paid top-ups: 2')).toBeInTheDocument()
    // One read of pay-bridge serves the figure and the table
    const reads = vi
      .mocked(api.get)
      .mock.calls.map(([url]) => url)
      .filter(
        (url) =>
          url.startsWith('/pay/topups?') ||
          url.startsWith('/api/user/topup/self?')
      )
    expect(reads).toEqual(['/pay/topups?p=1&page_size=100'])
  })

  it('filters the orders by status, leaving the total as it is', async () => {
    topups = [
      PAID,
      { ...PAID, id: 2, trade_no: 'USR7NOunpaid', status: 'pending' },
      { ...PAID, id: 3, trade_no: 'USR7NOexpired', status: 'expired' },
    ]
    await renderWallet(returning)
    const history = screen.getByRole('region', { name: 'Top-up history' })
    await within(history).findAllByText('USR7NOunpaid')
    const filter = within(history).getByRole('group', { name: 'Order status' })
    const shown = () =>
      ['USR7NOold', 'USR7NOunpaid', 'USR7NOexpired'].filter(
        (trade) => within(history).queryAllByText(trade).length > 0
      )
    expect(shown()).toEqual(['USR7NOold', 'USR7NOunpaid', 'USR7NOexpired'])

    fireEvent.click(within(filter).getByRole('button', { name: 'Not paid' }))
    expect(shown()).toEqual(['USR7NOunpaid'])
    fireEvent.click(within(filter).getByRole('button', { name: 'Closed' }))
    expect(shown()).toEqual(['USR7NOexpired'])
    fireEvent.click(within(filter).getByRole('button', { name: 'Credited' }))
    expect(shown()).toEqual(['USR7NOold'])
    fireEvent.click(within(filter).getByRole('button', { name: 'All' }))
    expect(shown()).toEqual(['USR7NOold', 'USR7NOunpaid', 'USR7NOexpired'])

    const figures = screen.getByRole('region', { name: 'Wallet' })
    expect(within(figures).getByText('¥10')).toBeInTheDocument()
    expect(within(figures).getByText('Paid top-ups: 1')).toBeInTheDocument()
  })

  it('says when no order has the status picked', async () => {
    await renderWallet(returning)
    const history = screen.getByRole('region', { name: 'Top-up history' })
    await within(history).findAllByText('USR7NOold')
    fireEvent.click(within(history).getByRole('button', { name: 'Not paid' }))
    expect(
      within(history).getByText('No orders with this status.')
    ).toBeInTheDocument()
    expect(
      within(history).queryByText('No top-ups yet.')
    ).not.toBeInTheDocument()
  })

  it('offers no status filter before the first order', async () => {
    topups = []
    await renderWallet(returning)
    const history = screen.getByRole('region', { name: 'Top-up history' })
    expect(
      await within(history).findByText('No top-ups yet.')
    ).toBeInTheDocument()
    expect(
      within(history).queryByRole('group', { name: 'Order status' })
    ).not.toBeInTheDocument()
  })

  it('says the total covers only the latest 500 orders when there are more', async () => {
    topups = Array.from({ length: 501 }, (_, i) => ({
      ...PAID,
      id: i + 1,
      trade_no: `USR7NOrow-${i + 1}`,
    }))
    await renderWallet(returning)
    const figures = screen.getByRole('region', { name: 'Wallet' })
    expect(await within(figures).findByText('¥5,000')).toBeInTheDocument()
    expect(
      within(figures).getByText('Latest 500 orders only')
    ).toBeInTheDocument()
    const history = screen.getByRole('region', { name: 'Top-up history' })
    expect(
      within(history).getByText('Latest 500 orders only')
    ).toBeInTheDocument()
  })

  it('tops up in a dialog: ¥100 with its bonus by default', async () => {
    subscriptions = [sub({})]
    await renderWallet(returning)
    fireEvent.click(await screen.findByRole('button', { name: 'Top up' }))
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })

    expect(dialog).toHaveTextContent(
      '¥1 = $10. Single payments from ¥10 get up to 20% bonus.'
    )
    const chip = await within(dialog).findByRole('radio', {
      name: '¥100+10%',
    })
    expect(chip).toHaveAttribute('aria-checked', 'true')
    expect(
      await line('bw-res', 'You get $1,000 + $100 bonus')
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(/^Bonus credit lasts 90 days/)
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('button', { name: 'Continue to pay ¥100' })
    ).toBeEnabled()
    expect(
      within(dialog).getByText(
        'Credited to this account: 小熊 (signed in with GitHub)'
      )
    ).toBeInTheDocument()
  })

  it('works out custom amounts by the same tiers', async () => {
    await renderWallet(returning, { initialTab: 'topup' })
    const input = await screen.findByRole('textbox', {
      name: 'Custom amount in yuan',
    })
    fireEvent.change(input, { target: { value: '150' } })
    expect(
      await line('bw-res', 'You get $1,500 + $150 bonus')
    ).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '¥100+10%' })).toHaveAttribute(
      'aria-checked',
      'false'
    )
    fireEvent.change(input, { target: { value: '0' } })
    expect(
      screen.getByText('Enter a whole number from 1 to 10000')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Continue to pay' })
    ).toBeDisabled()
    // picking a button again empties the field
    fireEvent.click(screen.getByRole('radio', { name: '¥50+8%' }))
    expect(input).toHaveValue('')
    expect(await line('bw-res', 'You get $500 + $40 bonus')).toBeInTheDocument()
  })

  it('says an amount is under the minimum only once typing stops, and links it to the field', async () => {
    topupInfo = { ...topupInfo, min_topup: 100 }
    await renderWallet(returning, { initialTab: 'topup' })
    const input = await screen.findByRole('textbox', {
      name: 'Custom amount in yuan',
    })

    fireEvent.change(input, { target: { value: '5' } })
    expect(
      screen.queryByText('The minimum top-up is $100')
    ).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(
      screen.getByRole('button', { name: /^Continue to pay/ })
    ).toBeDisabled()

    const message = await screen.findByText('The minimum top-up is $100')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', message.closest('p')?.id)
  })

  it('says an amount is under the minimum as soon as the field is left', async () => {
    topupInfo = { ...topupInfo, min_topup: 100 }
    await renderWallet(returning, { initialTab: 'topup' })
    const input = await screen.findByRole('textbox', {
      name: 'Custom amount in yuan',
    })

    fireEvent.change(input, { target: { value: '5' } })
    fireEvent.blur(input)

    expect(screen.getByText('The minimum top-up is $100')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })

  it('opens on the amount picked on the overview', async () => {
    await renderWallet(returning, { initialAmount: 300 })
    expect(
      await screen.findByRole('textbox', { name: 'Custom amount in yuan' })
    ).toHaveValue('30')
    expect(await line('bw-res', 'You get $300 + $15 bonus')).toBeInTheDocument()
  })

  it('preselects the gift pack for a new account', async () => {
    await renderWallet(
      {
        ...returning,
        quota: 5 * DOLLAR,
        used_quota: 0,
        request_count: 0,
      },
      { initialTab: 'topup' }
    )
    const gift = await screen.findByRole('radio', { name: '新人礼包 ¥9.9' })
    expect(gift).toHaveAttribute('aria-checked', 'true')
    expect(
      await line('bw-res', 'You get $200, valid for 30 days')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Continue to pay ¥9.9' })
    ).toBeEnabled()
  })

  it('offers the starter pack once per account, top-ups before or not', async () => {
    RULES.first = { pay: 6, bonus: 40, days: 30, plan_id: 5 }
    plans = []
    await renderWallet(returning, { initialTab: 'topup' })
    const card = await screen.findByRole('radio', { name: /^Starter pack/ })
    expect(card).toHaveAttribute('aria-checked', 'true')
    expect(card).toHaveTextContent('Once per account')
    expect(card).toHaveTextContent('You get $100 (incl. $40 bonus)')
    expect(card).toHaveTextContent(/¥6\s*Usual price ¥10/)
    expect(
      await line('bw-res', 'You get $60 + $40 bonus, valid for 30 days')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Continue to pay ¥6' })
    ).toBeEnabled()
    // the amount buttons show their tier only
    expect(screen.getByRole('radio', { name: '¥10+3%' })).toBeInTheDocument()
  })

  it('does not offer the starter pack once the user has had it', async () => {
    RULES.first = { pay: 6, bonus: 40, days: 30, plan_id: 5 }
    subscriptions = [sub({ plan_id: 5, status: 'expired' })]
    await renderWallet(returning, { initialTab: 'topup' })
    expect(
      await screen.findByRole('radio', { name: '¥10+3%' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('radio', { name: /^Starter pack/ })
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/^Starter pack:/)).not.toBeInTheDocument()
  })

  it('promises no bonus when the rules cannot be read', async () => {
    rulesOk = false
    await renderWallet(returning, { initialTab: 'topup' })
    expect(
      await screen.findByRole('radio', { name: '¥100' })
    ).toBeInTheDocument()
    expect(await line('bw-res', 'You get $1,000')).toBeInTheDocument()
    expect(screen.getByText('Exchange rate: ¥1 = $10')).toBeInTheDocument()
    expect(screen.queryByText(/Single payments from/)).not.toBeInTheDocument()
  })

  it('opens the redemption code dialog from older ?tab=code links', async () => {
    await renderWallet(returning, { initialTab: 'code' })
    const dialog = await screen.findByRole('dialog', {
      name: 'Redemption code',
    })
    expect(
      within(dialog).getByRole('button', { name: 'Redeem' })
    ).toBeDisabled()
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'ABC-123' },
    })
    expect(within(dialog).getByRole('button', { name: 'Redeem' })).toBeEnabled()
  })

  it('says what arrived when pay-bridge sends the payer back', async () => {
    const done = nowSec() - 30
    topups = [
      {
        id: 9,
        user_id: 7,
        amount: 1000,
        money: 100,
        trade_no: 'USR7NOabc123',
        payment_method: 'alipay',
        create_time: done - 60,
        complete_time: done,
        status: 'success',
      },
    ]
    subscriptions = [sub({ start_time: done + 1, amount_total: 100 * DOLLAR })]
    await renderWallet(returning, { paid: 'USR7NOabc123' })
    expect(
      await line('bw-paid', 'Payment received: $1,000 added, plus $100 bonus')
    ).toBeInTheDocument()
  })

  it('does not count an earlier order’s bonus as this one’s', async () => {
    RULES.first = { pay: 6, bonus: 40, days: 30, plan_id: 5 }
    const done = nowSec() - 30
    topups = [
      {
        ...PAID,
        id: 9,
        amount: 100,
        money: 10,
        trade_no: 'USR7NOsecond',
        create_time: done - 20,
        complete_time: done,
      },
    ]
    // the starter pack bought a minute before
    subscriptions = [
      sub({
        id: 2,
        plan_id: 5,
        start_time: done - 60,
        amount_total: 40 * DOLLAR,
      }),
    ]
    await renderWallet(returning, { paid: 'USR7NOsecond' })
    expect(
      await line('bw-paid', 'Payment received: $100 added')
    ).toBeInTheDocument()

    // this order's own 3% bonus, granted after it was credited
    subscriptions = [
      ...subscriptions,
      sub({
        id: 3,
        plan_id: 3,
        start_time: done + 2,
        amount_total: 3 * DOLLAR,
      }),
    ]
    await act(() =>
      client.invalidateQueries({ queryKey: ['bear-wallet', 'subscriptions'] })
    )
    expect(
      await line('bw-paid', 'Payment received: $100 added, plus $3 bonus')
    ).toBeInTheDocument()
  })

  it('names the starter pack’s bonus on the starter top-up', async () => {
    RULES.first = { pay: 6, bonus: 40, days: 30, plan_id: 5 }
    const done = nowSec() - 30
    topups = [
      {
        ...PAID,
        id: 9,
        amount: 60,
        money: 6,
        trade_no: 'USR7NOstarter',
        create_time: done - 20,
        complete_time: done,
      },
    ]
    subscriptions = [
      sub({
        id: 2,
        plan_id: 5,
        start_time: done + 1,
        amount_total: 40 * DOLLAR,
      }),
    ]
    await renderWallet(returning, { paid: 'USR7NOstarter' })
    expect(
      await line('bw-paid', 'Payment received: $60 added, plus $40 bonus')
    ).toBeInTheDocument()
  })

  it('says the gift pack arrived only once the wallet holds it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      await renderWallet(returning, { paid: 'SUBUSR7NOnotpaid' })
      expect(
        await screen.findByText('Confirming your payment…')
      ).toBeInTheDocument()
      expect(
        screen.queryByText('Payment received. The gift pack is in your wallet.')
      ).not.toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(3000 * 25)
      expect(
        await screen.findByText(
          'The payment is not confirmed yet. Refresh this page in a few minutes.'
        )
      ).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says the gift pack arrived when the wallet holds it', async () => {
    subscriptions = [sub({ plan_id: 4, amount_total: 200 * DOLLAR })]
    await renderWallet(returning, { paid: 'SUBUSR7NOgift' })
    expect(
      await screen.findByText(
        'Payment received. The gift pack is in your wallet.'
      )
    ).toBeInTheDocument()
  })

  it('pages through more than 100 orders', async () => {
    topups = Array.from({ length: 101 }, (_, i) => ({
      ...PAID,
      id: i + 1,
      trade_no: `USR7NOrow-${i + 1}`,
      create_time: PAID.create_time - i,
    }))
    await renderWallet(returning)
    const history = screen.getByRole('region', { name: 'Top-up history' })
    for (let shown = 20; shown <= 100; shown += 20) {
      expect(
        await within(history).findAllByText(`USR7NOrow-${shown}`)
      ).toHaveLength(2)
      const more = within(history).getByRole('button', { name: 'Show more' })
      await waitFor(() =>
        expect(more).not.toHaveAttribute('aria-disabled', 'true')
      )
      fireEvent.click(more)
    }
    expect(await within(history).findAllByText('USR7NOrow-101')).toHaveLength(2)
    expect(
      within(history).queryByRole('button', { name: 'Show more' })
    ).not.toBeInTheDocument()
  })

  it('shows more of the status picked without asking pay-bridge again', async () => {
    const user = userEvent.setup()
    topups = Array.from({ length: 45 }, (_, i) => ({
      ...PAID,
      id: i + 1,
      trade_no: `USR7NOrow-${i + 1}`,
      status: i % 2 ? 'pending' : 'success',
    }))
    await renderWallet(returning)
    const history = screen.getByRole('region', { name: 'Top-up history' })
    await within(history).findAllByText('USR7NOrow-1')
    fireEvent.click(within(history).getByRole('button', { name: 'Not paid' }))
    expect(within(history).getAllByText('USR7NOrow-40')).toHaveLength(2)
    expect(within(history).queryByText('USR7NOrow-42')).not.toBeInTheDocument()
    const reads = () =>
      vi
        .mocked(api.get)
        .mock.calls.filter(([url]) => url.startsWith('/pay/topups?')).length
    const before = reads()

    const more = within(history).getByRole('button', { name: 'Show more' })
    more.focus()
    await user.keyboard('{Enter}')
    // 22 unpaid orders: 20, then the last 2, and the button goes
    expect(within(history).getAllByText('USR7NOrow-44')).toHaveLength(2)
    expect(
      within(history).queryByRole('button', { name: 'Show more' })
    ).not.toBeInTheDocument()
    expect(reads()).toBe(before)
  })

  it('truncates a long order number inside its cell', async () => {
    const trade = `USR7NO${'x'.repeat(60)}`
    topups = [{ ...PAID, trade_no: trade }]
    await renderWallet(returning)
    const history = screen.getByRole('region', { name: 'Top-up history' })
    const [phone, column] = await within(history).findAllByText(trade)
    // Auto table layout ignores max-width on a cell, so the limit sits on the
    // element that truncates.
    expect(column).toHaveClass('max-w-56')
    expect(column.closest('td')).not.toHaveClass('max-w-56')
    expect(phone).toHaveClass('max-w-32')
    expect(phone.closest('td')).not.toHaveClass('max-w-32')
  })

  it('shows the order number under the time on phones, with a button that copies it', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    await renderWallet(returning)
    const history = screen.getByRole('region', { name: 'Top-up history' })

    const copy = await within(history).findByRole('button', {
      name: 'Copy order number: USR7NOold',
    })
    const time = copy.closest('td')
    expect(time).toBe(within(history).getAllByRole('row')[1].firstElementChild)
    expect(copy.parentElement).toHaveClass('sm:hidden')
    expect(copy.parentElement).toHaveTextContent('USR7NOold')

    await user.click(copy)
    expect(writeText).toHaveBeenCalledWith('USR7NOold')
  })

  it('moves between amounts with the arrow keys, one Tab stop per group', async () => {
    const user = userEvent.setup()
    subscriptions = [sub({})]
    await renderWallet(returning, { initialTab: 'topup' })
    const picked = await screen.findByRole('radio', { name: '¥100+10%' })
    const amounts = screen.getByRole('radiogroup', { name: 'Payment amount' })
    expect(
      within(amounts)
        .getAllByRole('radio')
        .filter((radio) => radio.tabIndex === 0)
    ).toEqual([picked])

    picked.focus()
    await user.keyboard('{ArrowRight}')
    const next = screen.getByRole('radio', { name: '¥300+15%' })
    await waitFor(() => expect(next).toHaveAttribute('aria-checked', 'true'))
    expect(next).toHaveFocus()
    expect(picked).toHaveAttribute('aria-checked', 'false')
    expect(
      await line('bw-res', 'You get $3,000 + $450 bonus')
    ).toBeInTheDocument()
  })

  it('moves between payment methods with the arrow keys', async () => {
    const user = userEvent.setup()
    await renderWallet(returning, { initialTab: 'topup' })
    const methods = await screen.findByRole('radiogroup', {
      name: 'Payment method',
    })
    const alipay = within(methods).getByRole('radio', { name: '支付宝' })
    expect(alipay).toHaveAttribute('aria-checked', 'true')
    expect(
      within(methods).getByRole('radio', { name: '微信' })
    ).toHaveAttribute('tabindex', '-1')

    alipay.focus()
    await user.keyboard('{ArrowRight}')
    const wechat = within(methods).getByRole('radio', { name: '微信' })
    await waitFor(() => expect(wechat).toHaveAttribute('aria-checked', 'true'))
    expect(wechat).toHaveFocus()
  })

  it('starts from the default amount each time the dialog opens', async () => {
    subscriptions = [sub({})]
    await renderWallet(returning)
    fireEvent.click(await screen.findByRole('button', { name: 'Top up' }))
    fireEvent.click(await screen.findByRole('radio', { name: '¥50+8%' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )

    fireEvent.click(screen.getByRole('button', { name: 'Top up' }))
    expect(
      await screen.findByRole('radio', { name: '¥100+10%' })
    ).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: '¥50+8%' })).toHaveAttribute(
      'aria-checked',
      'false'
    )
  })

  it('formats the exchange rate in the interface language', async () => {
    await i18next.changeLanguage('fr')
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    expect(dialog).toHaveTextContent(/1\s¥ = 10\s\$/)
  })
  it('charges what New API quotes, and matches the tier to that sum', async () => {
    // A top-up group ratio of 0.8: ¥100 of credit costs ¥80
    payMoney = async (amount) => ({
      message: 'success',
      data: (amount * 0.08).toFixed(2),
    })
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    expect(
      await within(dialog).findByRole('button', {
        name: 'Continue to pay ¥80',
      })
    ).toBeEnabled()
    // ¥80 reaches the ¥50 tier (8%), not the ¥100 one
    expect(
      await line('bw-res', 'You get $1,000 + $80 bonus')
    ).toBeInTheDocument()
    // The button shows what is charged, and so does the rate
    expect(
      within(dialog).getByRole('radio', { name: '¥80+8%' })
    ).toHaveAttribute('aria-checked', 'true')
    expect(dialog).toHaveTextContent(/^Top up¥1 = \$12\.5\. /)
    expect(api.post).toHaveBeenCalledWith(
      '/api/user/amount',
      { amount: 1000 },
      expect.anything()
    )
  })

  it('leaves the rate out when New API discounts amounts unevenly', async () => {
    payMoney = async (amount) => ({
      message: 'success',
      data: (amount === 1000 ? 90 : amount * 0.1).toFixed(2),
    })
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    expect(
      await within(dialog).findByRole('radio', { name: '¥90+8%' })
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText('Single payments from ¥10 get up to 20% bonus.')
    ).toBeInTheDocument()
    expect(dialog).not.toHaveTextContent('¥1 =')
  })

  it('shows the starter pack only once New API charges its price', async () => {
    RULES.first = { pay: 6, bonus: 40, days: 30, plan_id: 5 }
    plans = []
    const waiting: Array<() => void> = []
    payMoney = (amount) =>
      new Promise((resolve) => {
        waiting.push(() =>
          resolve({ message: 'success', data: (amount * 0.08).toFixed(2) })
        )
      })
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    await waitFor(() => expect(waiting.length).toBeGreaterThan(0))
    // Nothing to pick until the prices are in, so nothing jumps
    expect(within(dialog).queryAllByRole('radio')).toHaveLength(0)

    for (const answer of waiting) answer()
    expect(
      await within(dialog).findByRole('radio', { name: '¥80+8%' })
    ).toHaveAttribute('aria-checked', 'true')
    expect(
      within(dialog).queryByRole('radio', { name: /^Starter pack/ })
    ).not.toBeInTheDocument()
  })

  it('holds the pay button until New API has quoted the amount', async () => {
    let answer: () => void = () => undefined
    payMoney = (amount) =>
      new Promise((resolve) => {
        const done = () =>
          resolve({ message: 'success', data: (amount * 0.1).toFixed(2) })
        if (amount === 1500) answer = done
        else done()
      })
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    fireEvent.change(
      await within(dialog).findByRole('textbox', {
        name: 'Custom amount in yuan',
      }),
      { target: { value: '150' } }
    )
    const pay = within(dialog).getByRole('button', { name: 'Continue to pay' })
    expect(pay).toBeDisabled()
    expect(pay).toHaveAttribute('aria-busy', 'true')

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/api/user/amount',
        { amount: 1500 },
        expect.anything()
      )
    )
    answer()
    expect(
      await within(dialog).findByRole('button', {
        name: 'Continue to pay ¥150',
      })
    ).toBeEnabled()
  })

  it('says why New API will not take an amount', async () => {
    payMoney = async (amount) =>
      amount === 20
        ? { message: 'error', data: 'Payment amount is too low' }
        : { message: 'success', data: (amount * 0.1).toFixed(2) }
    await renderWallet(returning, { initialTab: 'topup' })
    const input = await screen.findByRole('textbox', {
      name: 'Custom amount in yuan',
    })
    fireEvent.change(input, { target: { value: '2' } })
    expect(
      await screen.findByText('Payment amount is too low')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Continue to pay' })
    ).toBeDisabled()
    // A refusal is final: asked once, no retry offered
    expect(
      vi
        .mocked(api.post)
        .mock.calls.filter(
          ([url, body]) =>
            url === '/api/user/amount' &&
            (body as { amount: number }).amount === 20
        )
    ).toHaveLength(1)
    expect(
      screen.queryByRole('button', { name: 'Retry' })
    ).not.toBeInTheDocument()
  })

  it('translates the refusal in the language shown now', async () => {
    i18next.addResourceBundle('fr', 'translation', {
      'Payment amount is too low': 'Montant trop faible',
    })
    try {
      payMoney = async (amount) =>
        amount === 20
          ? {
              message: 'error',
              data: 'Payment amount is too low',
              message_key: 'Payment amount is too low',
            }
          : { message: 'success', data: (amount * 0.1).toFixed(2) }
      await renderWallet(returning, { initialTab: 'topup' })
      fireEvent.change(
        await screen.findByRole('textbox', { name: 'Custom amount in yuan' }),
        { target: { value: '2' } }
      )
      expect(
        await screen.findByText('Payment amount is too low')
      ).toBeInTheDocument()
      await act(() => i18next.changeLanguage('fr'))
      expect(await screen.findByText('Montant trop faible')).toBeInTheDocument()
    } finally {
      i18next.removeResourceBundle('fr', 'translation')
    }
  })

  it('retries a price that did not load, then offers a retry', async () => {
    // Retry at once instead of backing off for seconds
    client.setDefaultOptions({ queries: { retry: false, retryDelay: 1 } })
    let offline = true
    payMoney = async (amount) => {
      if (offline && amount === 1500) throw new Error('Network Error')
      return { message: 'success', data: (amount * 0.1).toFixed(2) }
    }
    const askedFor1500 = () =>
      vi
        .mocked(api.post)
        .mock.calls.filter(
          ([url, body]) =>
            url === '/api/user/amount' &&
            (body as { amount: number }).amount === 1500
        ).length
    await renderWallet(returning, { initialTab: 'topup' })
    fireEvent.change(
      await screen.findByRole('textbox', { name: 'Custom amount in yuan' }),
      { target: { value: '150' } }
    )
    expect(
      await screen.findByText('Could not get the amount to pay.')
    ).toBeInTheDocument()
    expect(askedFor1500()).toBeGreaterThan(1)
    expect(
      screen.getByRole('button', { name: 'Continue to pay' })
    ).toBeDisabled()

    offline = false
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(
      await screen.findByRole('button', { name: 'Continue to pay ¥150' })
    ).toBeEnabled()
  })

  it('says so when the order cannot be checked', async () => {
    historyFails = true
    await renderWallet(returning, { paid: 'USR7NOabc123' })
    expect(
      await screen.findByText(
        'Could not check this payment. Refresh this page in a few minutes.'
      )
    ).toBeInTheDocument()
  })

  it('asks New API in tokens when quota shows as tokens', async () => {
    status = {
      price: 0.1,
      quota_display_type: 'TOKENS',
      quota_per_unit: DOLLAR,
    }
    payMoney = async (amount) => ({
      message: 'success',
      data: ((amount / DOLLAR) * 0.1).toFixed(2),
    })
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    expect(
      await within(dialog).findByText(/^¥1 = 5,000,000 tokens\./)
    ).toBeInTheDocument()
    const pay = await within(dialog).findByRole('button', {
      name: 'Continue to pay ¥100',
    })
    expect(api.post).toHaveBeenCalledWith(
      '/api/user/amount',
      { amount: 1000 * DOLLAR },
      expect.anything()
    )
    fireEvent.click(pay)
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/api/user/pay',
        { amount: 1000 * DOLLAR, payment_method: 'alipay' },
        expect.anything()
      )
    )
  })

  it('names the credit apart from the yuan price when quota shows in yuan', async () => {
    status = { price: 0.1, quota_display_type: 'CNY', usd_exchange_rate: 7 }
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    expect(
      await within(dialog).findByText(/^¥1 = ¥70 of credit\./)
    ).toBeInTheDocument()
  })

  it('links to where codes are sold when the site sets one', async () => {
    topupInfo = { ...topupInfo, topup_link: 'https://shop.example/codes' }
    await renderWallet(returning, { initialTab: 'code' })
    const dialog = await screen.findByRole('dialog', {
      name: 'Redemption code',
    })
    expect(
      await within(dialog).findByRole('link', { name: /Get one here/ })
    ).toHaveAttribute('href', 'https://shop.example/codes')
  })

  it('offers no shop link when the site sets none', async () => {
    await renderWallet(returning, { initialTab: 'code' })
    const dialog = await screen.findByRole('dialog', {
      name: 'Redemption code',
    })
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows a retry, not an empty history, when the orders cannot load', async () => {
    historyFails = true
    await renderWallet(returning)
    const history = screen.getByRole('region', { name: 'Top-up history' })
    expect(
      await within(history).findByText('Failed to load')
    ).toBeInTheDocument()
    expect(
      within(history).queryByText('No top-ups yet.')
    ).not.toBeInTheDocument()
    const figures = screen.getByRole('region', { name: 'Wallet' })
    expect(
      await within(figures).findByRole('button', { name: 'Retry' })
    ).toBeInTheDocument()

    historyFails = false
    fireEvent.click(within(history).getByRole('button', { name: 'Retry' }))
    // Once in its column, once under the time for phones
    expect(await within(history).findAllByText('USR7NOold')).toHaveLength(2)
  })

  it('stops saying it is confirming once it stops asking', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      topups = [{ ...PAID, trade_no: 'USR7NOwait', status: 'pending' }]
      await renderWallet(returning, { paid: 'USR7NOwait' })
      expect(
        await screen.findByText('Confirming your payment…')
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(3000 * 25)
      expect(
        await screen.findByText(
          'The payment is not confirmed yet. Refresh this page in a few minutes.'
        )
      ).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['failed', 'The payment did not go through.'],
    ['expired', 'This order expired before it was paid.'],
  ])('says so when the order has %s', async (status, text) => {
    topups = [{ ...PAID, trade_no: 'USR7NOgone', status }]
    await renderWallet(returning, { paid: 'USR7NOgone' })
    expect(await screen.findByText(text)).toBeInTheDocument()
  })
})

describe('对冲基金 as a coupon on the next top-up', () => {
  // local time: the wallet shows the deadline in the reader's own zone
  const UNTIL = Math.floor(new Date(2027, 0, 12, 23, 30).getTime() / 1000)

  /** pay-bridge's answer for an account that picked 对冲基金 */
  function hedged(hedge: Record<string, unknown>, grants: object[] = []) {
    return {
      wrapped: {
        eligible: true,
        open: true,
        starts_at: 0,
        ends_at: UNTIL,
        days: 30,
        plan_id: 9,
        report: null,
        round: {
          tier: 'prismatic',
          offers: ['lux', 'egg', 'hedge'],
          refreshed: true,
          pick: 'hedge',
          picked_at: UNTIL - 14 * DAY,
          coin: null,
          hedge: {
            until: UNTIL,
            mult: 10,
            cap: 500,
            bonus_days: 180,
            ...hedge,
          },
        },
        grants,
      },
    }
  }
  const open = () => hedged({ state: 'open', bonus: null })
  /** pay-bridge asks for a single payment of ¥50 or more */
  const min50 = () => hedged({ state: 'open', bonus: null, min_pay: 50 })
  const wrappedReads = () =>
    vi.mocked(api.get).mock.calls.filter(([url]) => url === '/pay/wrapped')
      .length

  beforeEach(() => {
    vi.useFakeTimers({
      now: new Date(2027, 0, 2, 12).getTime(),
      toFake: ['Date'],
    })
    status = { price: 1 }
    payMoney = async (amount) => ({
      message: 'success',
      data: amount.toFixed(2),
    })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('says on the wallet what the next top-up gets and until when, and nothing of the tiers', async () => {
    wrapped = open()
    await renderWallet(returning)
    const deal = await screen.findByRole('button', { name: /^Hedge fund/ })
    expect(deal).toHaveTextContent(
      'Hedge fund Next top-up only: 10× bonus, up to $500 · Until January 12'
    )
    // one offer at a time: the tier line under it would read as a second one that adds up
    expect(screen.queryByText(/^Single payments from/)).toBeNull()
    fireEvent.click(deal)
    expect(
      await screen.findByRole('dialog', { name: 'Top up' })
    ).toBeInTheDocument()
  })

  it('shows the coupon in the dialog as one line of values, and each amount with the dollars it gets', async () => {
    wrapped = open()
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    const card = await waitFor(() => {
      const el = dialog.querySelector('.bw-coupon')
      if (!el) throw new Error('no coupon yet')
      return el as HTMLElement
    })
    expect(card).toHaveTextContent(
      /^Hedge fundUntil Jan 12, 23:30Next top-up only: 10× bonus, up to \$500 · No refund on that top-up$/
    )
    for (const name of [
      '¥10+$100',
      '¥20+$200',
      '¥50+$500',
      '¥100+$500',
      '¥300+$500',
      '¥500+$500',
    ]) {
      expect(within(dialog).getByRole('radio', { name })).toBeInTheDocument()
    }
    // "up to 20% bonus" beside these amounts would contradict them
    expect(within(dialog).queryByText(/get up to 20% bonus/)).toBeNull()
  })

  it('splits the bonus under the result into its two parts, each with when it arrives and how long it lasts', async () => {
    wrapped = open()
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    await within(dialog).findByRole('radio', { name: '¥50+$500' })
    await line('bw-res', 'You get $50 + $500 bonus')
    const rows = () =>
      [...dialog.querySelectorAll('.bw-coupon-row')].map(
        (row) => row.textContent
      )
    expect(rows()).toEqual([
      'Hedge fund $496 · Expected within 24 hours · Valid for 180 days',
      'Top-up bonus $4 · Arrives at once · Valid for 90 days',
    ])
    expect(dialog.querySelector('.bw-warn')).toBeNull()
    fireEvent.click(within(dialog).getByRole('radio', { name: '¥500+$500' }))
    await line('bw-res', 'You get $500 + $500 bonus')
    expect(rows()).toEqual([
      'Hedge fund $400 · Expected within 24 hours · Valid for 180 days',
      'Top-up bonus $100 · Arrives at once · Valid for 90 days',
    ])
    // a payment under the tiers has only the coupon's part
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: '5' },
    })
    await line('bw-res', 'You get $5 + $50 bonus')
    expect(rows()).toEqual([
      'Hedge fund $50 · Expected within 24 hours · Valid for 180 days',
    ])
  })

  it('opens on the smallest amount that gets the whole coupon', async () => {
    wrapped = open()
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    expect(
      await within(dialog).findByRole('radio', { name: '¥50+$500' })
    ).toHaveAttribute('aria-checked', 'true')
    expect(await line('bw-res', 'You get $50 + $500 bonus')).toBeInTheDocument()
    expect(dialog.querySelector('.bw-hint')).toBeNull()
    // the tier bonus's own terms do not describe this bonus
    expect(within(dialog).queryByText(/^Bonus credit lasts/)).toBeNull()
  })

  it('warns that a smaller payment spends the coupon on less', async () => {
    wrapped = open()
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    fireEvent.click(
      await within(dialog).findByRole('radio', { name: '¥10+$100' })
    )
    expect(await line('bw-res', 'You get $10 + $100 bonus')).toBeInTheDocument()
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'This payment uses up the hedge fund. Pay ¥50 to get all $500.'
    )
  })

  describe('when pay-bridge asks for a single payment of ¥50 or more', () => {
    it('reads as pay this much, get that much', async () => {
      wrapped = min50()
      await renderWallet(returning)
      expect(
        await screen.findByRole('button', { name: /^Hedge fund/ })
      ).toHaveTextContent(
        'Hedge fund One payment of ¥50 or more gets $500 · Until January 12'
      )
    })

    it('a smaller amount keeps its own bonus and leaves the coupon, with no warning', async () => {
      wrapped = min50()
      await renderWallet(returning, { initialTab: 'topup' })
      const dialog = await screen.findByRole('dialog', { name: 'Top up' })
      expect(
        await within(dialog).findByRole('radio', { name: '¥50+$500' })
      ).toHaveAttribute('aria-checked', 'true')
      for (const name of ['¥10+3%', '¥20+5%', '¥100+$500']) {
        expect(within(dialog).getByRole('radio', { name })).toBeInTheDocument()
      }
      fireEvent.click(within(dialog).getByRole('radio', { name: '¥20+5%' }))
      expect(await line('bw-res', 'You get $20 + $1 bonus')).toBeInTheDocument()
      expect(dialog.querySelector('.bw-coupon-row')).toBeNull()
      expect(within(dialog).queryByRole('alert')).toBeNull()
    })
  })

  it('says a payment with a larger bonus of its own gets nothing from the coupon', async () => {
    wrapped = open()
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    await within(dialog).findByRole('radio', { name: '¥50+$500' })
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: '3000' },
    })
    expect(
      await line('bw-res', 'You get $3,000 + $600 bonus')
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'This payment already gets a larger bonus, so the hedge fund adds nothing and is used up.'
    )
    expect(dialog.querySelector('.bw-coupon-row')).toBeNull()
  })

  it('leaves the coupon out when pay-bridge does not say its numbers', async () => {
    wrapped = hedged({
      state: 'open',
      bonus: null,
      mult: undefined,
      cap: undefined,
      bonus_days: undefined,
    })
    await renderWallet(returning, { initialTab: 'topup' })
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    expect(
      await within(dialog).findByRole('radio', { name: '¥100+10%' })
    ).toHaveAttribute('aria-checked', 'true')
    expect(dialog.querySelector('.bw-coupon')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Hedge fund/ })).toBeNull()
  })

  it('says the bonus is on its way once a top-up has taken the coupon', async () => {
    wrapped = hedged({ state: 'paying', bonus: 480 }, [
      {
        kind: 'hedge',
        seq: 0,
        due_at: UNTIL - 10 * DAY,
        amount: 480,
        state: 'scheduled',
      },
    ])
    await renderWallet(returning)
    expect(
      await line(
        'bw-pending-text',
        'Hedge fund bonus $480 on its way · Expected within 24 hours · Valid for 180 days'
      )
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Hedge fund/ })).toBeNull()
  })

  it('asks again until pay-bridge has worked the bonus out, the receipt gone or not', async () => {
    // an order has taken the coupon; its bonus is not worked out yet
    wrapped = hedged({ state: 'paying', bonus: null })
    await renderWallet(returning)
    expect(
      await line(
        'bw-pending-text',
        'Hedge fund bonus on its way · Expected within 24 hours · Valid for 180 days'
      )
    ).toBeInTheDocument()
    const before = wrappedReads()
    wrapped = hedged({ state: 'paying', bonus: 496 }, [
      {
        kind: 'hedge',
        seq: 0,
        due_at: UNTIL - 10 * DAY,
        amount: 496,
        state: 'scheduled',
      },
    ])
    expect(
      await screen.findByText(
        (_, element) =>
          Boolean(element?.classList.contains('bw-pending-text')) &&
          element?.textContent?.startsWith(
            'Hedge fund bonus $496 on its way'
          ) === true,
        {},
        { timeout: 6000 }
      )
    ).toBeInTheDocument()
    expect(wrappedReads()).toBeGreaterThan(before)
  }, 10_000)

  it('reads the coupon again each time the dialog opens', async () => {
    wrapped = open()
    await renderWallet(returning)
    const deal = await screen.findByRole('button', { name: /^Hedge fund/ })
    const before = wrappedReads()
    // another tab's top-up took it meanwhile
    wrapped = hedged({ state: 'paying', bonus: null })
    fireEvent.click(deal)
    const dialog = await screen.findByRole('dialog', { name: 'Top up' })
    await waitFor(() => expect(wrappedReads()).toBeGreaterThan(before))
    await waitFor(() => expect(dialog.querySelector('.bw-coupon')).toBeNull())
  })

  it('says nothing more once the bonus has arrived', async () => {
    wrapped = hedged({ state: 'paid', bonus: 480 }, [
      {
        kind: 'hedge',
        seq: 0,
        due_at: UNTIL - 10 * DAY,
        amount: 480,
        state: 'done',
      },
    ])
    await renderWallet(returning)
    await screen.findByRole('button', { name: /^Single payments/ })
    expect(document.querySelector('.bw-pending')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Hedge fund/ })).toBeNull()
  })
})

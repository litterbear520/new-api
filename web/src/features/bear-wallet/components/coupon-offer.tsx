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
import { Trans } from 'react-i18next'

import { couponIsFlat, type TopupCoupon } from '../lib/coupon'
import { usd } from '../lib/format'
import { yuan } from '../lib/rules'

/** What the coupon gives, in one line of values */
export function CouponOffer(props: {
  coupon: TopupCoupon
  locale: string | undefined
}) {
  const { coupon, locale } = props
  const values = {
    min: yuan(coupon.min, locale),
    mult: coupon.mult,
    cap: usd(coupon.cap, locale),
  }
  const components = { g: <b className='bw-bonus' /> }
  if (couponIsFlat(coupon)) {
    return (
      <Trans
        i18nKey='One payment of <g>{{min}}</g> or more gets <g>{{cap}}</g>'
        values={values}
        components={components}
      />
    )
  }
  if (coupon.min > 0) {
    return (
      <Trans
        i18nKey='One payment of <g>{{min}}</g> or more gets <g>{{mult}}×</g>, up to <g>{{cap}}</g>'
        values={values}
        components={components}
      />
    )
  }
  return (
    <Trans
      i18nKey='Next top-up only: <g>{{mult}}×</g> bonus, up to <g>{{cap}}</g>'
      values={values}
      components={components}
    />
  )
}

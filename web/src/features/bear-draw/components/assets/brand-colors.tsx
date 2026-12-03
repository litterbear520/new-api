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
import { Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/** Most colours a kit keeps; the first is the main colour. */
export const MAX_BRAND_COLORS = 5

type BrandColorsProps = {
  colors: string[]
  onChange: (colors: string[]) => void
}

/** Colour swatches with the system picker; the first one is the main colour. */
export function BrandColors(props: BrandColorsProps) {
  const { t } = useTranslation()
  const set = (i: number, value: string) =>
    props.onChange(
      props.colors.map((c, j) => (j === i ? value.toUpperCase() : c))
    )
  const remove = (i: number) =>
    props.onChange(props.colors.filter((_, j) => j !== i))
  const add = () => props.onChange([...props.colors, '#888888'])

  return (
    <div className='bd-bk-colors'>
      {props.colors.map((c, i) => (
        // A colour has no id of its own: its place is what the user sees.
        // oxlint-disable-next-line react/no-array-index-key
        <div key={i} className='bd-bk-c' style={{ background: c }}>
          <input
            type='color'
            value={c.toLowerCase()}
            onChange={(e) => set(i, e.target.value)}
            aria-label={t('Brand colour {{n}}', { n: i + 1 })}
          />
          <button
            type='button'
            className='bd-bk-cx'
            aria-label={t('Remove brand colour {{n}}', { n: i + 1 })}
            onClick={() => remove(i)}
          >
            <X aria-hidden='true' />
          </button>
        </div>
      ))}
      {props.colors.length < MAX_BRAND_COLORS && (
        <button
          type='button'
          className='bd-bk-c bd-bk-cadd'
          aria-label={t('Add a colour')}
          onClick={add}
        >
          <Plus aria-hidden='true' />
        </button>
      )}
    </div>
  )
}

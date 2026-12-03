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
import type { TFunction } from 'i18next'
import {
  Images,
  type LucideIcon,
  Package,
  SwatchBook,
  UserRound,
} from 'lucide-react'

import { toIntlLocale } from '@/i18n/languages'

import type { KitKind } from '../../lib/assets/types'

/** Names each in quotes, joined as `language` joins a list: “A”、“B”和“C”. */
export function quotedNames(
  t: TFunction,
  language: string,
  names: string[]
): string {
  return new Intl.ListFormat(toIntlLocale(language), {
    type: 'conjunction',
  }).format(names.map((name) => t('“{{name}}”', { name })))
}

/** The four kinds of 我的素材, in the order of their tabs (L-01). */
export const KIT_KINDS: readonly KitKind[] = [
  'brand',
  'character',
  'product',
  'custom',
]

/** A tab's kind: the brand kits unless `tab` names another. */
export const kindOf = (tab: string | undefined): KitKind =>
  KIT_KINDS.find((k) => k === tab) ?? 'brand'

type KindText = {
  tab: string
  icon: LucideIcon
  /** The empty tab (L-02). */
  emptyTitle: string
  emptyText: string
  /** The description box (L-09). */
  placeholder: string
}

export function kindTexts(t: TFunction): Record<KitKind, KindText> {
  return {
    brand: {
      tab: t('Brand kits'),
      icon: SwatchBook,
      emptyTitle: t('Keep every picture on brand'),
      emptyText: t(
        'Save your logo, brand colours and fonts. The brand kit in use goes into every picture.'
      ),
      placeholder: t('Describe your brand: its style, tone and what it sells…'),
    },
    character: {
      tab: t('Characters'),
      icon: UserRound,
      emptyTitle: t('Save your characters'),
      emptyText: t(
        'Keep how a character looks, so it stays the same in every project.'
      ),
      placeholder: t('Describe the character…'),
    },
    product: {
      tab: t('Products'),
      icon: Package,
      emptyTitle: t('Save your products'),
      emptyText: t('Keep product photos and references for your projects.'),
      placeholder: t('Describe the product…'),
    },
    custom: {
      tab: t('Custom'),
      icon: Images,
      emptyTitle: t('Collect your own references'),
      emptyText: t('Keep any pictures you want to use again.'),
      placeholder: t('Describe these assets…'),
    },
  }
}

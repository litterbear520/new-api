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
import { t as translate } from 'i18next'

import { isQuotaError } from '@/features/draw/lib/storage'

import {
  KeyRefused,
  NotAPicture,
  TooLarge,
  takeIn,
} from '../../lib/assets/files'
import { NotHttps, Unreachable } from '../../lib/assets/import-url'
import type { LibraryFile } from '../../lib/assets/types'
import { SKIPPED_PICTURES_TEXT, storeFailedText } from '../../lib/attachments'

/*
 * Files coming into a kit (L-10, L-11): uploads (pictures only, 32 MB
 * each) and 导入 URL. Each goes into the library first (takeIn); the kit
 * page then puts them in a group.
 */

/** Why a file did not come in, as the page says it. */
export function intakeFailure(error: unknown, name: string): string {
  if (error instanceof TooLarge) {
    return translate('“{{name}}” is over 32 MB and was not added', { name })
  }
  if (error instanceof KeyRefused) {
    return translate(
      'This browser would not keep the file (a private window, or storage is full).'
    )
  }
  if (error instanceof NotAPicture) return translate(SKIPPED_PICTURES_TEXT)
  return translate(storeFailedText(error))
}

/**
 * Takes `files` into the library, in order; returns the ones that came in
 * and says why the others did not.
 */
export async function takeInUploads(
  uid: number,
  files: File[],
  say: (text: string) => void
): Promise<LibraryFile[]> {
  const added: LibraryFile[] = []
  let skipped = false
  for (const f of files) {
    try {
      const { file } = await takeIn(uid, {
        origin: 'upload',
        blob: f,
        name: f.name,
      })
      added.push(file)
    } catch (error) {
      if (error instanceof NotAPicture) skipped = true
      else say(intakeFailure(error, f.name))
      // A full browser takes no more files.
      if (isQuotaError(error) || error instanceof KeyRefused) break
    }
  }
  if (skipped) say(translate(SKIPPED_PICTURES_TEXT))
  return added
}

/** What 导入 URL says when a link does not come in. */
export function importFailure(error: unknown): string {
  if (error instanceof NotHttps) {
    return translate('Enter a link that starts with https://')
  }
  if (error instanceof TooLarge) return translate('The file is over 32 MB')
  if (error instanceof NotAPicture) {
    return translate(
      'This link is not a picture. The page takes PNG, JPEG, WebP, GIF, BMP, AVIF and HEIC.'
    )
  }
  if (error instanceof Unreachable) {
    return translate(
      'Could not read this link. Many sites do not let other pages read their pictures. Save the picture to your computer, then use Upload files.'
    )
  }
  return intakeFailure(error, '')
}

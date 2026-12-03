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
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import { takeIn } from '../../lib/assets/files'
import { fetchPicture } from '../../lib/assets/import-url'
import type { LibraryFile } from '../../lib/assets/types'
import { importFailure } from './intake'

type ImportUrlProps = {
  uid: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdded: (file: LibraryFile) => void
}

/** 导入 URL: a picture's https link, read by the browser. */
export function ImportUrlDialog(props: ImportUrlProps) {
  const { t } = useTranslation()
  const [href, setHref] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  /** The read under way; closing the window stops it. */
  const reading = useRef<AbortController | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const read = new AbortController()
    reading.current = read
    setBusy(true)
    setError('')
    try {
      const { blob, name } = await fetchPicture(href, read.signal)
      if (read.signal.aborted) return
      const { file } = await takeIn(props.uid, { origin: 'url', blob, name })
      if (read.signal.aborted) return
      props.onAdded(file)
      setHref('')
      props.onOpenChange(false)
    } catch (err) {
      if (!read.signal.aborted) setError(importFailure(err))
    } finally {
      if (reading.current === read) {
        reading.current = null
        setBusy(false)
      }
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) {
          reading.current?.abort()
          reading.current = null
          setBusy(false)
          setError('')
        }
        props.onOpenChange(open)
      }}
      title={t('Import URL')}
      description={t(
        'The link of a picture on the web, starting with https://'
      )}
      contentClassName='bd-pop bd-dlg bd-dlg-md'
      titleClassName='bd-dlg-t'
    >
      <form className='bd-as-url' noValidate onSubmit={(e) => void submit(e)}>
        <Input
          type='url'
          inputMode='url'
          required
          placeholder='https://'
          aria-label={t('Picture link')}
          aria-invalid={error ? true : undefined}
          value={href}
          onChange={(e) => setHref(e.target.value)}
        />
        {error && (
          <p className='bd-field-err' role='alert'>
            {error}
          </p>
        )}
        <Button type='submit' className='bd-btn-ink' disabled={busy}>
          {busy ? t('Importing…') : t('Import')}
        </Button>
      </form>
    </Dialog>
  )
}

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
import { Check, Copy } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'

import { imageModelName } from '../../lib/image-model'
import type { SentView } from '../../lib/pictures'

/**
 * 实际生图提示词: the full text one picture's image model received, with
 * the model, the ratio and how many pictures went with it; for a request
 * that never left the browser, what it would have sent. Read only.
 */
export default function SentPromptDialog(props: {
  view: SentView | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { copiedText, copyToClipboard } = useCopyToClipboard({
    successMessage: t('Copied'),
  })
  const sent = props.view?.sent ?? null
  const copied = sent != null && copiedText === sent.prompt
  return (
    <Dialog
      open={sent != null}
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={t('Prompt sent to the image model')}
      description={
        props.view?.left === false
          ? t(
              'This request was never sent, so nothing was charged. Below is what it would have sent.'
            )
          : t('The full text the image model received for this picture.')
      }
      contentClassName='bd-pop bd-dlg'
      titleClassName='bd-dlg-t'
      footer={
        sent && (
          <Button
            type='button'
            variant='outline'
            onClick={() => void copyToClipboard(sent.prompt)}
          >
            {copied ? (
              <Check aria-hidden='true' />
            ) : (
              <Copy aria-hidden='true' />
            )}
            {copied ? t('Copied') : t('Copy')}
          </Button>
        )
      }
    >
      {sent && (
        <div className='bd-sent'>
          <dl className='bd-sent-dl'>
            <dt>{t('Request')}</dt>
            <dd>{props.view?.left === false ? t('Not sent') : t('Sent')}</dd>
            <dt>{t('Image model')}</dt>
            <dd>{imageModelName(sent.model)}</dd>
            <dt>{t('Aspect ratio')}</dt>
            <dd>{sent.ratio === 'auto' ? t('Auto') : sent.ratio}</dd>
            <dt>{t('Reference pictures')}</dt>
            <dd>
              {sent.pictures
                ? t('{{count}} attached', { count: sent.pictures })
                : t('None')}
            </dd>
          </dl>
          <pre
            className='bd-sent-text'
            aria-label={t('Prompt sent to the image model')}
          >
            {sent.prompt}
          </pre>
        </div>
      )}
    </Dialog>
  )
}

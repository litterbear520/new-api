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
import { Check, Folder, Upload } from 'lucide-react'
import { lazy, Suspense, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

import { RefThumb } from '../composer/composer-refs'
import {
  missingText,
  OTHER,
  pickedDeliverables,
  type StartField,
  textOf,
} from './start-spec'
import type { StartFormState } from './use-start-form'

const AssetPicker = lazy(() => import('../assets/asset-picker'))

type UploadDef = Extract<StartField, { kind: 'upload' }>
type ChoiceDef = Extract<StartField, { kind: 'choice' }>

const Star = () => (
  <span className='bd-sf-req' aria-hidden='true'>
    *
  </span>
)

/** 要做哪些: a skill's deliverables, all ticked at first (H-16). */
function Deliverables(props: { form: StartFormState }) {
  const { t } = useTranslation()
  const { spec, draft } = props.form
  const picked = new Set(pickedDeliverables(spec, draft).map((d) => d.key))
  return (
    <div className='bd-sf-field' role='group' aria-label={t('What to make')}>
      <span className='bd-sf-l'>{t('What to make')}</span>
      <div className='bd-sf-dels'>
        {spec.deliverables.map((d) => {
          const on = picked.has(d.key)
          return (
            <button
              key={d.key}
              type='button'
              className={cn('bd-sf-del', on && 'is-on')}
              aria-pressed={on}
              onClick={() => props.form.tick(d.key)}
            >
              <Check aria-hidden='true' />
              <b>{d.label}</b>
              {d.sub && <span>{d.sub}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function ChoiceField(props: { form: StartFormState; field: ChoiceDef }) {
  const { t } = useTranslation()
  const { field, form } = props
  const picked = form.draft.picks[field.key] ?? []
  const options = field.other ? [...field.options, OTHER] : field.options
  return (
    <div className='bd-sf-field' role='group' aria-label={field.label}>
      <span className='bd-sf-l'>
        {field.label}
        {field.multi && <span className='bd-sf-any'>{t('(pick any)')}</span>}
      </span>
      <div className='bd-sf-opts'>
        {options.map((o) => (
          <button
            key={o}
            type='button'
            className={cn('bd-sf-opt', picked.includes(o) && 'is-on')}
            aria-pressed={picked.includes(o)}
            onClick={() => form.pick(field, o)}
          >
            {o === OTHER ? t('Other') : o}
          </button>
        ))}
      </div>
      {picked.includes(OTHER) && (
        <Input
          className='bd-sf-in'
          value={form.draft.values[field.key] ?? ''}
          onChange={(e) => form.setValue(field.key, e.target.value)}
          aria-label={t('{{question}}: other', { question: field.label })}
          placeholder={t('Type your answer')}
        />
      )}
    </div>
  )
}

function UploadField(props: { form: StartFormState; field: UploadDef }) {
  const { t } = useTranslation()
  const { field, form } = props
  const input = useRef<HTMLInputElement>(null)
  const [assets, setAssets] = useState(false)
  const labelId = useId()
  const files = form.draft.files
  const room = field.max - files.length - form.coming
  return (
    <div
      className='bd-sf-field'
      role='group'
      aria-labelledby={labelId}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void form.addFiles(field, [...e.dataTransfer.files])
      }}
    >
      <span id={labelId} className='bd-sf-l'>
        {field.label}
        {field.required && <Star />}
      </span>
      <div className='bd-sf-pics'>
        {files.map((f, i) => (
          <RefThumb
            key={f.id}
            att={f}
            n={files.length > 1 ? i + 1 : undefined}
            onRemove={() => form.removeFile(f.id)}
          />
        ))}
        {Array.from({ length: form.coming }, (_, i) => (
          <div
            key={i}
            className='bd-ref bd-ref-coming'
            role='status'
            aria-label={t('Adding picture…')}
          />
        ))}
        {room > 0 && (
          <>
            <button
              type='button'
              className='bd-ref bd-ref-add'
              onClick={() => input.current?.click()}
            >
              <Upload aria-hidden='true' />
              <span>{t('Upload')}</span>
            </button>
            <button
              type='button'
              className='bd-ref bd-ref-add'
              onClick={() => setAssets(true)}
            >
              <Folder aria-hidden='true' />
              <span>{t('My assets')}</span>
            </button>
          </>
        )}
      </div>
      <input
        ref={input}
        type='file'
        accept='image/*'
        multiple={field.max > 1}
        hidden
        aria-label={field.label}
        onChange={(e) => {
          const picked = [...(e.target.files ?? [])]
          e.target.value = ''
          void form.addFiles(field, picked)
        }}
      />
      {assets && (
        <Suspense fallback={null}>
          <AssetPicker
            open
            onOpenChange={(open) => {
              if (!open) setAssets(false)
            }}
            use={field.max === 1 ? 'one' : 'composer'}
            max={Math.max(0, room)}
            onPick={(picked) => form.addLibrary(field, picked)}
          />
        </Suspense>
      )}
    </div>
  )
}

function Field(props: { form: StartFormState; field: StartField }) {
  const { form, field } = props
  const id = useId()
  if (field.kind === 'choice') return <ChoiceField form={form} field={field} />
  if (field.kind === 'upload') return <UploadField form={form} field={field} />
  const value =
    field.kind === 'text'
      ? textOf(field, form.draft)
      : (form.draft.values.note ?? '')
  return (
    <div className='bd-sf-field'>
      <label htmlFor={id} className='bd-sf-l'>
        {field.label}
        {field.kind === 'text' && field.required && <Star />}
      </label>
      {field.kind === 'text' ? (
        <Input
          id={id}
          className='bd-sf-in'
          value={value}
          required={field.required}
          aria-invalid={field.required && !value.trim() ? true : undefined}
          onChange={(e) => form.setValue(field.key, e.target.value)}
        />
      ) : (
        <Textarea
          id={id}
          className='bd-sf-note'
          value={value}
          rows={2}
          onChange={(e) => form.setValue('note', e.target.value)}
        />
      )}
    </div>
  )
}

/**
 * Beside a start button that cannot be pressed yet: what is still
 * missing (还差：你的照片). `id` describes the button.
 */
export function MissingHint(props: { form: StartFormState; id: string }) {
  const { form } = props
  if (form.busy || !form.missing.length) return null
  return (
    <p id={props.id} className='bd-sf-miss'>
      {missingText(form.missing)}
    </p>
  )
}

/** The fields of a 开始制作 form; read-only while it is being sent. */
export function StartForm(props: { form: StartFormState }) {
  const { form } = props
  return (
    <fieldset className='bd-sf' disabled={form.busy}>
      {form.spec.deliverables.length > 0 && <Deliverables form={form} />}
      {form.spec.fields.map((f) => (
        <Field key={f.key} form={form} field={f} />
      ))}
    </fieldset>
  )
}

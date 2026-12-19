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
import i18next from 'i18next'
import { describe, expect, test } from 'vitest'

import en from '@/i18n/locales/en.json'
import fr from '@/i18n/locales/fr.json'
import ja from '@/i18n/locales/ja.json'
import ru from '@/i18n/locales/ru.json'
import vie from '@/i18n/locales/vi.json'
import zhTW from '@/i18n/locales/zh-TW.json'
import zh from '@/i18n/locales/zh.json'

import { shownPrompt, startsInAlt } from '../components/gallery/gallery-item'
import {
  parseTemplate,
  templateText,
} from '../components/gallery/prompt-template'
import {
  ideaSpec,
  missing,
  missingText,
  OTHER,
  skillSpec,
  toStart,
} from '../components/start/start-spec'
import { MAX_REFS } from '../constants'
import { GALLERY, type GalleryItem } from '../data/gallery'
import { emptyStartDraft, type StartDraft } from '../lib/start-draft'
import type { Attachment, Skill } from '../types'

/*
 * The 开始制作 form as data (batch ⑦ design 3.2, 3.3): what an idea or a
 * skill asks, what is still missing (after the replica's "required
 * questions must be filled before the submit button works"), and the
 * message startProject leaves in the new project's box.
 */

const idea = (over: Partial<GalleryItem>): GalleryItem =>
  ({
    id: 'g1',
    title: '复古写真',
    category: '写真',
    needsPhoto: false,
    ratio: '3:4',
    prompt: '一张复古写真',
    template: null,
    promptAlt: null,
    inputHint: null,
    more: [],
    ...over,
  }) as GalleryItem

const templated = idea({
  template:
    '一张{argument name="发色" default="金色"}头发的人站在{argument name="地点" default="海边"}',
  prompt: '一张金色头发的人站在海边',
})

const withPhoto = idea({
  id: 'g2',
  needsPhoto: true,
  inputHint: '**输入：** 一张正脸照片',
  ratio: 'auto',
})

const photo: Attachment = { id: 'img-1', w: 600, h: 800, name: 'me.jpg' }

const skill = {
  id: 'taobao-main-set',
  name: '淘宝主图套图',
  deliverables: [
    { label: '主图', ratio: '1:1', size: '800×800' },
    { label: '卖点图', ratio: '1:1', size: '800×800' },
    { label: '场景图', ratio: '3:4', size: '750×1000' },
  ],
  questions: [
    {
      q: '风格？',
      multi: true,
      options: ['简约', '国潮', '可爱'],
      other: true,
    },
    { q: '背景?', multi: false, options: ['白底', '场景'], other: false },
  ],
} as unknown as Skill

const draft = (over: Partial<StartDraft>): StartDraft => ({
  ...emptyStartDraft(),
  ...over,
})

/** The keys of the required fields still empty. */
const empty = (spec: ReturnType<typeof ideaSpec>, d: StartDraft) =>
  missing(spec, d).map((f) => f.key)

describe('an idea', () => {
  test('each blank of its template is a required text, its default filled in', () => {
    const spec = ideaSpec(templated)
    expect(
      spec.fields
        .filter((f) => f.kind === 'text')
        .map((f) => [
          f.label,
          f.kind === 'text' && f.initial,
          f.kind === 'text' && f.required,
        ])
    ).toEqual([
      ['发色', '金色', true],
      ['地点', '海边', true],
    ])
    // the defaults count as filled in
    expect(empty(spec, emptyStartDraft())).toEqual([])
  })

  test('the idea wall’s blanks are asked in every language; the prompt keeps the template’s words', async () => {
    const templated = GALLERY.filter((it) => it.template)
    const blanks = new Set(
      templated.flatMap((it) =>
        parseTemplate(it.template ?? '').flatMap((p) =>
          p.kind === 'slot' ? [p.name] : []
        )
      )
    )
    expect(blanks.size).toBeGreaterThan(0)
    const files = { en, fr, ja, ru, vi: vie, zh, 'zh-TW': zhTW }
    for (const [lng, file] of Object.entries(files)) {
      const words = file.translation as Record<string, unknown>
      const missingWords = [...blanks].filter(
        (b) => typeof words[b] !== 'string'
      )
      expect(missingWords, lng).toEqual([])
    }
    // English shows them as the template names them
    const english = en.translation as Record<string, unknown>
    expect([...blanks].filter((b) => english[b] !== b)).toEqual([])

    const hair = templated.find((it) => it.template?.includes('"hair color"'))
    if (!hair) throw new Error('no idea with a hair color blank')
    i18next.addResourceBundle('zh', 'translation', zh.translation)
    await i18next.changeLanguage('zh')
    try {
      const spec = ideaSpec(hair)
      const labels = spec.fields.flatMap((f) =>
        f.kind === 'text' ? [f.label] : []
      )
      expect(labels).toContain('发色')
      expect(labels.join('')).not.toMatch(/[a-z]/)
      expect(toStart(spec, emptyStartDraft()).draft.text).toBe(
        templateText(parseTemplate(hair.template ?? ''))
      )
    } finally {
      await i18next.changeLanguage('en')
    }
  })

  test('a blank emptied stops it being sent until it is filled again', () => {
    const spec = ideaSpec(templated)
    const [hair] = spec.fields
    expect(empty(spec, draft({ values: { [hair.key]: '  ' } }))).toEqual([
      hair.key,
    ])
    expect(empty(spec, draft({ values: { [hair.key]: '粉色' } }))).toEqual([])
  })

  test('one that edits your photo asks for one picture, required, under its hint', () => {
    const spec = ideaSpec(withPhoto)
    const upload = spec.fields.find((f) => f.kind === 'upload')
    expect(upload).toMatchObject({
      label: '一张正脸照片',
      required: true,
      max: 1,
    })
    expect(empty(spec, emptyStartDraft())).toEqual([upload?.key])
    expect(empty(spec, draft({ files: [photo] }))).toEqual([])
    // the start button says what it still waits for
    expect(missingText(missing(spec, emptyStartDraft()))).toBe(
      'Still needed: 一张正脸照片'
    )
    // the others have no upload; every idea has 补充描述
    expect(ideaSpec(templated).fields.some((f) => f.kind === 'upload')).toBe(
      false
    )
    expect(spec.fields.at(-1)).toMatchObject({ kind: 'note' })
  })

  test('a hint in another language than the page asks for 你的照片 instead', () => {
    const label = (lang: string) =>
      ideaSpec(
        idea({ ...withPhoto, lang, inputHint: '**Input:** A face photo' })
      ).fields.find((f) => f.kind === 'upload')?.label
    // the tests show the page in English
    expect(label('en')).toBe('A face photo')
    expect(label('zh')).toBe('Your photo')
  })

  test('sent: the blanks answered, 补充描述 on its own line, the 玩法 and ratio along', () => {
    const spec = ideaSpec(templated)
    const [hair] = spec.fields
    const start = toStart(
      spec,
      draft({ values: { [hair.key]: '粉色', note: '  穿白裙子 ' } })
    )
    const text = '一张粉色头发的人站在海边\n穿白裙子'
    expect(start).toEqual({
      title: '复古写真',
      draft: {
        text,
        preset: {
          id: 'g1',
          title: '复古写真',
          needsPhoto: false,
          hint: '',
          prompt: text,
        },
        ratio: '3:4',
      },
      pictures: [],
    })
  })

  test('sent with its photo; 自动 leaves the ratio out; the other language is sent as it is', () => {
    const spec = ideaSpec(withPhoto)
    const start = toStart(spec, draft({ files: [photo] }), {
      alt: 'A vintage portrait',
    })
    expect(start.pictures).toEqual([photo])
    expect(start.draft.text).toBe('A vintage portrait')
    expect(start.draft).not.toHaveProperty('ratio')
    expect(start.draft.preset).toMatchObject({ id: 'g2', needsPhoto: true })
  })
})

describe('a skill', () => {
  test('its deliverables, its questions as choices, pictures and 补充描述; nothing is required', () => {
    const spec = skillSpec(skill)
    expect(spec.deliverables.map((d) => [d.label, d.sub])).toEqual([
      ['主图', '800×800 · 1:1'],
      ['卖点图', '800×800 · 1:1'],
      ['场景图', '750×1000 · 3:4'],
    ])
    expect(spec.fields.map((f) => f.kind)).toEqual([
      'choice',
      'choice',
      'upload',
      'note',
    ])
    expect(spec.fields[0]).toMatchObject({
      label: '风格？',
      multi: true,
      other: true,
    })
    expect(spec.fields[2]).toMatchObject({ required: false, max: MAX_REFS })
    expect(empty(spec, emptyStartDraft())).toEqual([])
  })

  test('nothing filled in: only the skill waits in the box', () => {
    expect(toStart(skillSpec(skill), emptyStartDraft()).draft).toEqual({
      text: '',
      skillId: 'taobao-main-set',
    })
  })

  test('answers as 题目：答案 lines (the question mark dropped), 其他 as typed, the deliverables left out named, a starter line last', () => {
    const spec = skillSpec(skill)
    const [style, ground] = spec.fields
    const start = toStart(
      spec,
      draft({
        picks: { [style.key]: ['简约', OTHER], [ground.key]: ['白底'] },
        values: { [style.key]: ' 赛博朋克 ', note: '保温杯，黑色' },
        deliverables: ['d0', 'd2'],
        files: [photo],
      }),
      { say: '帮我做一套主图' }
    )
    expect(start.draft.text).toBe(
      [
        '风格：简约、赛博朋克',
        '背景：白底',
        'To make: 主图、场景图',
        '保温杯，黑色',
        '帮我做一套主图',
      ].join('\n')
    )
    expect(start.title).toBe('淘宝主图套图')
    expect(start.pictures).toEqual([photo])
  })

  test('其他 picked but left empty adds nothing', () => {
    const spec = skillSpec(skill)
    const [style] = spec.fields
    const start = toStart(spec, draft({ picks: { [style.key]: [OTHER] } }))
    expect(start.draft.text).toBe('')
  })
})

describe('the prompt an idea starts with', () => {
  const english = idea({
    lang: 'en',
    prompt: 'A figure of the person in the photo',
    promptAlt: { lang: 'zh', prompt: '把照片里的人做成手办' },
  })

  test('a Chinese page starts on the Chinese version of an English prompt', () => {
    expect(shownPrompt(english, 'zh')).toBe('把照片里的人做成手办')
    expect(shownPrompt(english, 'zh-TW')).toBe('把照片里的人做成手办')
    expect(shownPrompt(english, 'en')).toBe(english.prompt)
    expect(shownPrompt(english, 'ja')).toBe(english.prompt)
  })

  test('not when it has blanks to fill, or no Chinese version', () => {
    const blanks = { ...english, template: templated.template }
    expect(startsInAlt(blanks, 'zh')).toBe(false)
    expect(startsInAlt(idea({ lang: 'en', prompt: 'x' }), 'zh')).toBe(false)
    const chinese = idea({
      lang: 'zh',
      promptAlt: { lang: 'en', prompt: 'A vintage portrait' },
    })
    expect(shownPrompt(chinese, 'zh')).toBe(chinese.prompt)
  })
})

test('this round’s new words are in all 7 languages, translated', () => {
  const keys = [
    'Still needed: {{list}}',
    'Use this picture',
    'Could not read the file',
    '(pick any)',
  ]
  const files = { en, fr, ja, ru, vi: vie, zh, 'zh-TW': zhTW }
  const english = en.translation as Record<string, string>
  for (const [lng, file] of Object.entries(files)) {
    const words = file.translation as Record<string, string>
    for (const k of keys) {
      expect(typeof words[k], `${lng} ${k}`).toBe('string')
      if (lng !== 'en') expect(words[k], `${lng} ${k}`).not.toBe(english[k])
    }
  }
})

test('no idea’s description shows notes meant for whoever made the list', () => {
  const notes = GALLERY.filter((it) =>
    /空位|可替换|参数|\[[^\]]*\]|\{[^}]*\}/.test(it.why ?? '')
  ).map((it) => it.id)
  expect(notes).toEqual([])
})

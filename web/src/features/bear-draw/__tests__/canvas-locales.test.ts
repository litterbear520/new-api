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
import { describe, expect, test } from 'vitest'

import en from '@/i18n/locales/en.json'
import fr from '@/i18n/locales/fr.json'
import ja from '@/i18n/locales/ja.json'
import ru from '@/i18n/locales/ru.json'
import vi from '@/i18n/locales/vi.json'
import zhTW from '@/i18n/locales/zh-TW.json'
import zh from '@/i18n/locales/zh.json'

import { canvasLabels } from '../components/canvas/canvas-labels'

/*
 * The canvas's words in all 7 languages: none of the 5 translated ones
 * still shows the English text, save names and sizes that read the same
 * there (the list below, each with why).
 */

/** The canvas's own text: every key its labels ask for. */
function labelKeys(): string[] {
  const keys: string[] = []
  const t = ((k: string) => {
    keys.push(k)
    return k
  }) as unknown as TFunction
  const L = canvasLabels(t)
  // The labels that take a value ask for their key when called.
  for (const v of Object.values(L)) if (typeof v === 'function') v(1 as never)
  return keys
}

/** What the panels and the toolbar's controls say (canvas-panels, canvas-object-bar, image-generator). */
const PAGE_KEYS = [
  'Layers',
  'No objects yet',
  'Show',
  'Canvas background',
  'Custom',
  'Follow the theme',
  'Picture',
  'Group (layer)',
  'Edit object',
  'Font',
  'Font size',
  'Color',
  'Fill color',
  'Stroke color',
  'Text in the shape',
  'Layout',
  'Auto',
  'Manual',
  'Frame preset',
  'A4 1024*1754',
  'Web page 1366*768',
  'Width',
  'Height',
  'Width options',
  'Height options',
  'Fit content',
  'Fixed width ({{n}})',
  'Fixed height ({{n}})',
  'Lock aspect ratio',
  'X position',
  'Y position',
  'Rotation',
  // 图像生成器 (image-generator.tsx)
  'Draw one directly',
  'Write the picture you want; it is drawn exactly as written',
  'Reference pictures',
  'Reference picture {{n}}',
  'Remove reference picture {{n}}',
  'Upload pictures',
  'Pick from the canvas',
  'At most {{count}} reference pictures',
  'Reference pictures can add up to at most {{size}}; the last ones were not added',
  'Low quality',
  'Medium quality',
  'High quality',
  'PNG · {{quality}} · 1 picture',
  'Generate 1 picture',
  'Generate · ≈{{cost}}',
  'Drawing…',
  'Start drawing ({{keys}})',
  'This account has no image model, so nothing can be drawn here.',
]

/** The same as English there, and right: by language, key → why. */
const SAME: Record<string, Record<string, string>> = {
  all: {
    'A4 1024*1754': 'a paper size and its pixels',
    PNG: 'a file format’s name',
    JPEG: 'a file format’s name',
    SVG: 'a file format’s name',
    PDF: 'a file format’s name',
  },
  fr: {
    'Rectangle (R)': 'French spells it so',
    'Ellipse (O)': 'French spells it so',
    Auto: 'French says auto',
    Zoom: 'French says zoom',
    '{{count}} s': 's is the French unit too',
    Vibrance: 'French photo editors say vibrance',
    Saturation: 'French spells it so',
    Grain: 'French says grain',
    '，': 'a comma is written so in French',
  },
  ru: {
    Zoom: 'kept as in the rest of the Russian interface',
    '，': 'a comma is written so in Russian',
  },
  vi: {
    Zoom: 'kept as in the rest of the Vietnamese interface',
    '，': 'a comma is written so in Vietnamese',
  },
}

const LOCALES = { fr, ja, ru, vi, 'zh-TW': zhTW } as const
const english = en.translation as Record<string, string>

describe('the canvas in 7 languages', () => {
  const keys = [...new Set([...labelKeys(), ...PAGE_KEYS])]

  test('every key is in English and Chinese', () => {
    const chinese = zh.translation as Record<string, string>
    expect(keys.filter((k) => !(k in english))).toEqual([])
    expect(
      keys.filter(
        (k) => !chinese[k] || (chinese[k] === english[k] && !(k in SAME.all))
      )
    ).toEqual([])
  })

  test.each(Object.entries(LOCALES))(
    '%s: nothing left in English',
    (lang, file) => {
      const words = file.translation as Record<string, string>
      const same = { ...SAME.all, ...SAME[lang] }
      const left = keys.filter((k) => words[k] === english[k] && !(k in same))
      expect(left).toEqual([])
    }
  )

  test('the tool bar’s 导出 PNG makes a PNG; the dialog is called what the pane’s 导出 is', () => {
    const L = canvasLabels(
      ((k: string) =>
        (zh.translation as Record<string, string>)[k] ??
        k) as unknown as TFunction
    )
    expect(L.exportPng).toBe('导出 PNG')
    expect(L.exportMore).toBe('更多导出格式')
    expect(L.export).toBe('导出')
  })

  test('导出’s words as decided (12-03 review)', () => {
    const zhT = zh.translation as Record<string, string>
    const L = canvasLabels(((k: string, o?: Record<string, string>) =>
      (zhT[k] ?? k).replaceAll(
        /\{\{(\w+)\}\}/g,
        (_, n: string) => o?.[n] ?? ''
      )) as unknown as TFunction)
    expect({
      exportSelection: L.exportSelection,
      formatHtml: L.formatHtml,
      formatPptx: L.formatPptx,
      formatPptxEditable: L.formatPptxEditable,
      formatPsd: L.formatPsd,
      formatSetZip: L.formatSetZip,
      exportEmpty: L.exportEmpty,
      exportFailed: L.exportFailed,
      exportLoadFailed: L.exportLoadFailed,
      exportNoteJpeg: L.exportNoteJpeg,
      exportNotePages: L.exportNotePages,
      exportNoteSetLatest: L.exportNoteSetLatest,
      exportNoteSetPicked: L.exportNoteSetPicked,
      exportedCanvas: L.exportedCanvas,
      exportedSelection: L.exportedSelection,
      exportGoesOn: L.exportGoesOn,
      exportSet: L.exportSet,
    }).toEqual({
      exportSelection: '导出所选',
      formatHtml: 'HTML（网页）',
      formatPptx: 'PPTX（整页图）',
      formatPptxEditable: 'PPTX（可编辑文字）',
      formatPsd: 'PSD（分层）',
      formatSetZip: '套图打包（ZIP）',
      exportEmpty: '没有可导出的内容。隐藏的元素、没画完或失败的图不会导出。',
      exportFailed: '导出失败，可能有图片无法加载，请重试。',
      exportLoadFailed: '该格式加载失败，请检查网络后重试。',
      exportNoteJpeg: '透明区域会填成白色',
      exportNotePages: '每个画框一页，画框外的内容合成最后一页',
      exportNoteSetLatest: '按交付尺寸打包最新一组套图',
      exportNoteSetPicked: '按交付尺寸打包选中的套图',
      exportedCanvas: '已导出整幅画布',
      exportedSelection: '已导出所选内容',
      exportGoesOn: '正在导出，完成后自动下载',
      exportSet: '导出这一组',
    })
    expect(
      zhT[
        'This set has nothing to export. Hidden pictures and pictures not finished are left out.'
      ]
    ).toBe('这一组没有可导出的图。隐藏或没画好的图不会导出。')
  })

  test('a kind keeps its key letter, which the layers list cuts off', () => {
    for (const file of Object.values(LOCALES)) {
      const words = file.translation as Record<string, string>
      for (const [k, letter] of [
        ['Text (T)', 'T'],
        ['Rectangle (R)', 'R'],
        ['Line (L)', 'L'],
        ['Frame (F)', 'F'],
      ]) {
        expect(words[k]).toMatch(new RegExp(`\\s\\(${letter}\\)$`))
      }
    }
  })
})

/*
 * The image model, 直接画一张 and failure words as the user picked them
 * (12-02): this page says 画, not 出图, 生图 or 生成; 扣钱, not 扣款; and
 * 你的账号. Traditional Chinese follows; the usage log has a place for its
 * link in every language.
 */
describe('the drawing words as picked (12-02)', () => {
  const PICKED: Record<string, string> = {
    'Image model': '画图模型',
    'Image model: {{name}}': '画图模型：{{name}}',
    'Only the model you pick is used. If it cannot draw a picture, that picture fails and is not charged.':
      '选了哪个就只用哪个，画不出来不会自动换，也不扣钱。',
    'Draw one directly': '直接画一张',
    'Draw one directly · as written, on the canvas, not in the chat':
      '直接画一张 · 按原话画在画布上，不进对话',
    'Write the picture you want; it is drawn exactly as written':
      '写下想画的画面，按原话直接画',
    'Generate · ≈{{cost}}': '开始画 · ≈{{cost}}',
    'Generate 1 picture': '开始画 1 张',
    'Drawing…': '正在画…',
    'This account has no image model, so nothing can be drawn here.':
      '你的账号还没有可用的画图模型，暂时不能画图。',
    'Prompt sent to the image model': '发给模型的提示词',
    'The full text the image model received for this picture.':
      '画这张图时发给画图模型的全文。',
    Sent: '已发送',
    'Not sent': '未发送',
    'This request was never sent, so nothing was charged. Below is what it would have sent.':
      '这次请求没发出去，没扣钱。下面是本来要发的全文。',
    'Timed out or the connection dropped; this picture was not drawn':
      '超时或网络中断，没收到这张图',
    'This account cannot use this image model; pick another one':
      '你的账号不能用这个画图模型，换一个试试',
    'The drawing token had expired; try again':
      '画图凭证过期了，已自动更新，再试一次就行',
    'Not charged': '没扣钱',
    'May have been charged; see the usage log': '是否扣钱请到「{{log}}」确认',
    'This project was also changed in another tab. Where both changed the same thing, that tab’s change was kept; your other changes are kept.':
      '这个项目在另一个标签页也改过，改到同一处的以那边为准，其他改动都保留了。',
    'Default · {{name}}': '默认 · {{name}}',
    '{{count}} attached': '{{count}} 张',
  }
  const chinese = zh.translation as Record<string, string>

  test('Chinese says them as picked', () => {
    const shown = Object.fromEntries(
      Object.keys(PICKED).map((k) => [k, chinese[k]])
    )
    expect(shown).toEqual(PICKED)
  })

  test('Traditional Chinese has each of them, none in English or Simplified', () => {
    const tw = zhTW.translation as Record<string, string>
    for (const k of Object.keys(PICKED)) {
      expect(tw[k], k).toBeTruthy()
      expect(tw[k], k).not.toBe(english[k])
    }
    expect(tw['Draw one directly']).toBe('直接畫一張')
    expect(tw['Not charged']).toBe('沒扣錢')
  })

  test('none of them says 出图, 生图, 生成 or 扣款', () => {
    const said = Object.values(PICKED).filter((w) =>
      /出图|生图|生成|扣款/.test(w)
    )
    expect(said).toEqual([])
  })

  test('the usage log has one place for its link in all 7 languages', () => {
    const KEY = 'May have been charged; see the usage log'
    for (const file of [en, zh, ...Object.values(LOCALES)]) {
      const words = (file.translation as Record<string, string>)[KEY]
      expect(words.split('{{log}}'), words).toHaveLength(2)
    }
  })

  test('the keys renamed with their meaning are gone', () => {
    for (const file of [en, zh, ...Object.values(LOCALES)]) {
      expect(file.translation).not.toHaveProperty(['Image generator'])
      expect(file.translation).not.toHaveProperty([
        'What shall we create today?',
      ])
    }
  })

  test('the meanings that changed changed in English too', () => {
    expect(
      english[
        'Only the model you pick is used. If it cannot draw a picture, that picture fails and is not charged.'
      ]
    ).toMatch(/no other model/)
    expect(
      english['Timed out or the connection dropped; this picture was not drawn']
    ).toMatch(/did not arrive/)
    expect(english['The drawing token had expired; try again']).toMatch(
      /renewed/
    )
  })
})

/*
 * The picture tools' words as picked (12-03), after another model went
 * over them: 画, not 生成; the old keys whose meaning changed are gone.
 */
describe('the picture tools’ words as picked (12-03)', () => {
  const PICKED: Record<string, string> = {
    'Remove the background of this picture; keep only the subject, with the details of its edges, on a transparent background.':
      '去掉这张图的背景，只留主体，边缘保留细节，做成透明背景。',
    'Remove these things from the picture and fill in the background to match what is around them. To remove:':
      '去掉图里不需要的东西，按周围画面自然补好背景。要去掉：',
    'Keep the subject’s design, colors and details, and show it from another angle. New angle:':
      '保留主体的样子、颜色和细节，换个角度来画。新的角度：',
    'Move this thing in the picture to a new place; keep the rest as it is and fill in the background where it was. What to move, and where:':
      '把图里的物体移到新位置，其余保持不变，原来的位置按周围画面补好。移动什么、移到哪里：',
    'Put this design on a real object; keep the details of the pattern, and match the object’s perspective, material and light. The object:':
      '把这张图放到实物上，保留图案细节，贴合实物的角度、材质和光线。实物是：',
    'Describe how to change it…': '说说想怎么改…',
    'Soft pastels': '柔和浅色',
    'Gradient background': '渐变背景',
    'Another picture is still drawing; try again once it is done.':
      '另一张图还在画，画好后再试',
    'No text was found in this picture': '没有识别到图里的文字',
    'Draw new picture': '开始画新图',
    'Split into {{count}} layers; drag to move them':
      '已拆成 {{count}} 个图层，可直接拖动',
    'The background of this picture is not one plain color. You can remove the background first, then split it into layers':
      '背景不是纯色，可以先用「去背景」再拆分图层',
    'More than 12 parts; too many to split': '可拆分的部分超过 12 块，拆不了',
    'Some of the selection is locked; unlock it to merge':
      '选中的元素里有锁定的，解锁后才能合并',
    'Could not read the text this time; try again': '这次没识别成功，再试一次',
    'Drawing a new picture leaves the original as it is; clear a line to remove that text.':
      '改好后重画一张新图，原图不动；清空某行可删掉这处字。',
    'Leave empty to remove this text': '留空则删掉这处文字',
    'Change text in picture · reads the text first (small chat fee), then draws a new picture':
      '改文字 · 先识字（扣少量对话费），再按修改画新图',
    'Split into layers · plain background only, done on this device, free':
      '拆分图层 · 仅限纯色背景，本地拆分不扣钱',
    '{{name}} · fills the chat box for you to send':
      '{{name}} · 填入对话，由你发送',
    'Merge layers · flatten into one picture, free':
      '合并图层 · 合成一张图，不扣钱',
    'Merging layers…': '正在合并图层…',
    'Merged into one picture': '已合并成一张图',
    'Generate · ≈{{cost}}': '开始画 · ≈{{cost}}',
    'Draw new picture · ≈{{cost}}': '开始画新图 · ≈{{cost}}',
    'Read again': '重新识别',
    'Generate 1 picture': '开始画 1 张',
  }
  const chinese = zh.translation as Record<string, string>

  test('Chinese says them as picked', () => {
    const shown = Object.fromEntries(
      Object.keys(PICKED).map((k) => [k, chinese[k]])
    )
    expect(shown).toEqual(PICKED)
  })

  test('every language has each of them; Traditional Chinese neither English nor Simplified', () => {
    const tw = zhTW.translation as Record<string, string>
    for (const k of Object.keys(PICKED)) {
      for (const file of [en, ...Object.values(LOCALES)]) {
        expect((file.translation as Record<string, string>)[k], k).toBeTruthy()
      }
      expect(tw[k], k).not.toBe(english[k])
      if (/[这图对画发识钱删层体择]/.test(PICKED[k])) {
        expect(tw[k], k).not.toBe(PICKED[k])
      }
    }
    expect(tw['Draw new picture']).toBe('開始畫新圖')
  })

  test('the keys renamed with their meaning are gone in all 7', () => {
    for (const file of [en, zh, ...Object.values(LOCALES)]) {
      for (const old of [
        'Another picture is being drawn directly; try again once it is there.',
        'No text to change was found in this picture',
        'Apply text changes',
        'Layers made: {{count}}',
        'The reply about the text could not be read; try again',
      ]) {
        expect(file.translation).not.toHaveProperty([old])
      }
    }
  })

  test('none of them says 生成', () => {
    expect(Object.values(PICKED).filter((w) => /生成/.test(w))).toEqual([])
  })
})

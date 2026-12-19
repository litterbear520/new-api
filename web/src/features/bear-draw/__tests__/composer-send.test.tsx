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
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { TFunction } from 'i18next'
import { createRef } from 'react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getImageBlob } from '@/features/draw/lib/storage'
import zh from '@/i18n/locales/zh.json'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { canvasLabels } from '../components/canvas/canvas-labels'
import { Composer, type ComposerHandle } from '../components/composer/composer'
import { presetOf } from '../components/composer/use-handle'
import { DEFAULT_PREFS } from '../constants'
import type { GalleryItem } from '../data/gallery'
import { writeComposerDraft } from '../lib/composer-draft'
import { storeAttachments } from '../lib/engine'
import type { Attachment, Project } from '../types'
import { picture, scene } from './canvas-fixture'

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))
vi.mock('@/features/draw/lib/storage', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/storage')>()),
  getImageBlob: vi.fn(async () => new Blob(['x'])),
}))
vi.mock('../lib/engine', () => ({
  storeAttachments: vi.fn(async () => []),
  estimatePicture: vi.fn(() => 0.03),
  isBusy: vi.fn(() => false),
}))

vi.mock('../hooks/use-env', () => {
  const env = {
    uid: 1,
    imageModels: [],
    brainModels: [],
    prices: new Map(),
    groupRatio: 1,
    balanceUsd: 10,
    loading: false,
    failed: false,
  }
  return { useBearDrawEnv: () => env }
})

/** A 玩法 that edits the user's own photo. */
const portrait = {
  id: 'id-photo',
  title: '证件照',
  ratio: '3:4',
  prompt: '把这张照片做成蓝底证件照',
  needsPhoto: true,
  inputHint: '**输入：**一张正脸照片',
} as GalleryItem

function setup(variant: 'home' | 'dock' = 'dock', projectId?: string) {
  const onSend = vi.fn()
  const ref = createRef<ComposerHandle>()
  render(
    <Composer
      ref={ref}
      variant={variant}
      projectId={projectId}
      onSend={onSend}
    />
  )
  const box = screen.getByRole('textbox', {
    name: 'Describe what you want to design',
  })
  return { onSend, ref, box, user: userEvent.setup() }
}

/**
 * A project opened from 开始制作 with the 玩法 `portrait`: its box starts
 * from the draft startProject left (prompt, 玩法, ratio; no photo yet).
 */
function setupWithPortrait() {
  writeComposerDraft('p-portrait', {
    v: 1,
    text: portrait.prompt,
    refs: [],
    preset: presetOf(portrait),
    ratio: '3:4',
  })
  return setup('dock', 'p-portrait')
}

beforeEach(() => {
  sessionStorage.clear()
  useBearDrawStore.setState({
    prefs: { ...DEFAULT_PREFS },
    brandKit: null,
    mySkills: [],
    live: {},
    projects: [],
  })
})

describe('Composer sending', () => {
  it('leaves the scrolling to the page when it is focused from outside', () => {
    const { ref, box } = setup('home')
    const focus = vi.spyOn(box, 'focus')

    act(() => ref.current?.focus())
    act(() => ref.current?.setText('a line'))
    act(() => ref.current?.setSkill(null))

    expect(focus).toHaveBeenCalledTimes(3)
    for (const call of focus.mock.calls) {
      expect(call[0]).toEqual({ preventScroll: true })
    }
  })

  it('adds the notes of a 圈选 after what is already typed', async () => {
    const { ref, box, user } = setup()
    await user.type(box, '整体再亮一点')

    act(() => ref.current?.appendText('①杯身换成白色'))
    expect(box).toHaveValue('整体再亮一点\n①杯身换成白色')

    // the same notes again (圈选 done twice) are not repeated
    act(() => ref.current?.appendText('①杯身换成白色'))
    expect(box).toHaveValue('整体再亮一点\n①杯身换成白色')
  })

  it('puts a picture tool’s sentence after what is typed, once, with the caret at its end', async () => {
    const { ref, box, user } = setup()
    await user.type(box, '保留文字')
    const line = '把这张图扩到新的比例，主体不变，背景自然延伸。新的比例：'
    act(() => ref.current?.appendText(line))
    expect(box).toHaveValue(`保留文字\n${line}`)
    const el = box as HTMLTextAreaElement
    expect(el.selectionStart).toBe(el.value.length)
    expect(el.selectionEnd).toBe(el.value.length)
    // The same tool again adds nothing.
    act(() => ref.current?.appendText(line))
    expect(box).toHaveValue(`保留文字\n${line}`)
  })

  it('each of the seven sentences as worded now goes in once, its tool pressed again', async () => {
    const { ref, box, user } = setup()
    await user.type(box, '保留文字')
    const zhT = ((k: string) =>
      (zh.translation as Record<string, string>)[k] ??
      k) as unknown as TFunction
    const lines = Object.values(canvasLabels(zhT).toolPrompts)
    expect(lines).toHaveLength(7)
    for (const line of lines) {
      act(() => ref.current?.appendText(line))
      act(() => ref.current?.appendText(line))
    }
    expect(box).toHaveValue(['保留文字', ...lines].join('\n'))
  })

  it('swaps the notes when the same picture is circled again', async () => {
    const { ref, box, user } = setup()
    await user.type(box, '整体再亮一点')
    act(() => ref.current?.appendText('①改红'))

    act(() => ref.current?.appendText('①改蓝', '①改红'))
    expect(box).toHaveValue('整体再亮一点\n①改蓝')
  })

  it('puts the notes of a 圈选 into an empty box as they are', () => {
    const { ref, box } = setup()
    act(() => ref.current?.appendText('①杯身换成白色'))
    expect(box).toHaveValue('①杯身换成白色')
  })

  it('sends the trimmed text when Enter is pressed, then clears', async () => {
    const { onSend, box, user } = setup()
    await user.type(box, '  给保温杯做主图  ')
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledWith({
      text: '给保温杯做主图',
      refs: [],
    })
    expect(box).toHaveValue('')
  })

  it('adds a new line on Shift+Enter instead of sending', async () => {
    const { onSend, box, user } = setup()
    await user.type(box, '第一行')
    await user.keyboard('{Shift>}{Enter}{/Shift}')
    expect(onSend).not.toHaveBeenCalled()
    expect(box).toHaveValue('第一行\n')
  })

  it('on a touch screen Enter adds a new line and the send button sends', async () => {
    const realMatchMedia = window.matchMedia
    const setMatchMedia = (value: typeof window.matchMedia) =>
      Object.defineProperty(window, 'matchMedia', { configurable: true, value })
    setMatchMedia((query) => ({
      ...realMatchMedia(query),
      matches: query === '(pointer: coarse)',
    }))
    try {
      const { onSend, box, user } = setup('home')
      await user.type(box, '第一行{Enter}第二行')
      expect(onSend).not.toHaveBeenCalled()
      expect(box).toHaveValue('第一行\n第二行')

      await user.click(screen.getByRole('button', { name: 'Send' }))
      expect(onSend).toHaveBeenCalledWith({
        text: '第一行\n第二行',
        refs: [],
      })
    } finally {
      setMatchMedia(realMatchMedia)
    }
  })

  it('does not send on the Enter that ends an IME composition', () => {
    const { onSend, box } = setup()
    fireEvent.change(box, { target: { value: 'baowenbei' } })
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
    expect(onSend).not.toHaveBeenCalled()
  })

  it('does not send empty text', async () => {
    const { onSend, box, user } = setup()
    await user.click(box)
    await user.keyboard('{Enter}')
    expect(onSend).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute(
      'aria-disabled',
      'true'
    )
  })
})

describe('Composer with a 玩法 that needs a photo', () => {
  it('shows its ratio, its prompt and asks for the photo', () => {
    const { box } = setupWithPortrait()
    expect(
      screen.getByRole('button', { name: 'Aspect ratio 3:4' })
    ).toBeVisible()
    expect(box).toHaveValue(portrait.prompt)
    expect(screen.getByRole('button', { name: 'Add your photo' })).toBeVisible()
  })

  it('blocks sending until a photo is attached, then sends it with the preset', async () => {
    const { ref, onSend, box, user } = setupWithPortrait()
    await user.click(box)
    await user.keyboard('{Enter}')
    expect(onSend).not.toHaveBeenCalled()

    const photo = { id: 'img-1', w: 800, h: 1000 }
    act(() => ref.current?.addRefs([photo]))
    expect(screen.queryByRole('button', { name: 'Add your photo' })).toBeNull()
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledWith({
      text: portrait.prompt,
      refs: [photo],
      presetId: 'id-photo',
      presetTitle: '证件照',
      ratio: '3:4',
    })
    // the next message starts from 自动 again
    expect(screen.getByRole('button', { name: 'Aspect ratio' })).toBeVisible()
  })

  it('leaves the brand kit out while the 玩法 is on, and × gives its ratio back', async () => {
    useBearDrawStore.setState({
      brandKit: {
        name: '山野',
        colors: ['#112233'],
        fonts: '',
        tone: '',
        points: [],
        logo: null,
        notes: '',
      },
    })
    const { box, user } = setupWithPortrait()
    expect(screen.queryByText('Brand: 山野')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Remove this preset' }))
    expect(box).toHaveValue('')
    expect(screen.getByText('Brand: 山野')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Aspect ratio' })).toBeVisible()
  })
})

describe('Composer with a skill picked over a 玩法', () => {
  it('drops the 玩法 and the ratio it brought, and keeps a ratio picked by hand', async () => {
    const { ref, user } = setupWithPortrait()
    expect(screen.getByText('Preset: 证件照')).toBeVisible()
    act(() => ref.current?.setSkill('taobao-main-set'))
    expect(screen.queryByText('Preset: 证件照')).toBeNull()
    expect(screen.getByRole('button', { name: 'Aspect ratio' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Aspect ratio' }))
    await user.click(screen.getByRole('button', { name: '4:3' }))
    act(() => ref.current?.setSkill('white-background'))
    expect(
      screen.getByRole('button', { name: 'Aspect ratio 4:3' })
    ).toBeVisible()
  })
})

describe('Composer ratio', () => {
  it('has no mode switch: the bar holds +, the ratio, the image model and the thinking effort', () => {
    setup()
    // 「出图模型」 is a model menu, not a mode
    expect(
      screen.queryByRole('button', { name: /^(Agent|Image mode)$/ })
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Aspect ratio' })).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Image model: Auto' })
    ).toBeVisible()
  })

  it('a picked ratio goes with one message, then is 自动 again', async () => {
    const { onSend, box, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Aspect ratio' }))
    await user.click(screen.getByRole('button', { name: '16:9' }))
    // picking closes the panel and shows the ratio on the chip
    expect(screen.queryByRole('button', { name: '9:16' })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Aspect ratio 16:9' })
    ).toBeVisible()

    await user.type(box, '一张横幅')
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenLastCalledWith({
      text: '一张横幅',
      refs: [],
      ratio: '16:9',
    })

    await user.type(box, '再来一张')
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenLastCalledWith({ text: '再来一张', refs: [] })
  })
})

/*
 * A project's box keeps what is written in it across a reload (S-26,
 * P-14, P-17; batch ⑦ design 3.5, after the replica's
 * skill-draft-browser checks).
 */
describe('a project’s box after a reload', () => {
  const pics: Attachment[] = ['一', '二', '三'].map((label, i) => ({
    id: `u-${i}`,
    w: 100,
    h: 100,
    label,
  }))
  const project = {
    id: 'p1',
    title: '保温杯',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: scene([
      picture('n1', { img: { id: 'i-n1', w: 10, h: 10 }, label: '首图' }),
    ]),
  } as Project

  function open(onSend = vi.fn()) {
    const ref = createRef<ComposerHandle>()
    const view = render(
      <Composer ref={ref} variant='dock' projectId='p1' onSend={onSend} />
    )
    const box = screen.getByRole('textbox', {
      name: 'Describe what you want to design',
    })
    return { ...view, ref, box, onSend, user: userEvent.setup() }
  }
  const labels = () => screen.queryAllByText(/^@/).map((el) => el.textContent)

  beforeEach(() => {
    sessionStorage.clear()
    vi.mocked(toast).mockClear()
    useBearDrawStore.setState({ projects: [project] })
  })

  it('keeps the skill, the text and three numbered pictures in their order', async () => {
    const first = open()
    act(() => first.ref.current?.setSkill('taobao-main-set'))
    await first.user.type(first.box, '给保温杯做主图')
    act(() => first.ref.current?.addRefs(pics))
    first.unmount()

    const { box } = open()
    expect(screen.getByText('淘宝主图套图')).toBeVisible()
    expect(box).toHaveValue('给保温杯做主图')
    expect(labels()).toEqual(['@一', '@二', '@三'])
    for (const n of ['1', '2', '3']) expect(screen.getByText(n)).toBeVisible()
  })

  it('keeps a message that was not taken', async () => {
    const first = open(vi.fn(() => false))
    await first.user.type(first.box, '再来一张')
    await first.user.keyboard('{Enter}')
    expect(first.onSend).toHaveBeenCalledTimes(1)
    first.unmount()

    expect(open().box).toHaveValue('再来一张')
  })

  it('is empty again once the message is sent', async () => {
    const first = open()
    act(() => first.ref.current?.setSkill('taobao-main-set'))
    await first.user.type(first.box, '再来一张')
    await first.user.keyboard('{Enter}')
    expect(first.onSend).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem('bear-draw.composer:p1')).toBeNull()
    first.unmount()

    expect(open().box).toHaveValue('')
    expect(screen.queryByText('淘宝主图套图')).toBeNull()
  })

  it('removing the skill keeps the text', async () => {
    const first = open()
    act(() => first.ref.current?.setSkill('taobao-main-set'))
    await first.user.type(first.box, '保温杯')
    await first.user.click(
      screen.getByRole('button', { name: 'Remove this skill' })
    )
    expect(first.box).toHaveValue('保温杯')
    first.unmount()

    expect(open().box).toHaveValue('保温杯')
    expect(screen.queryByText('淘宝主图套图')).toBeNull()
  })

  it('another skill picked with "/" keeps the text', async () => {
    const first = open()
    act(() => first.ref.current?.setSkill('taobao-main-set'))
    await first.user.type(first.box, '保温杯 /小红书')
    await first.user.keyboard('{Enter}')
    expect(first.box).toHaveValue('保温杯 ')
    expect(screen.getByText('小红书封面')).toBeVisible()
    first.unmount()

    expect(open().box).toHaveValue('保温杯 ')
    expect(screen.getByText('小红书封面')).toBeVisible()
  })

  it('takes out, once, pictures deleted since or gone from the canvas', async () => {
    vi.mocked(getImageBlob).mockImplementation(async (id) => {
      return id === 'u-gone' ? null : new Blob(['x'])
    })
    sessionStorage.setItem(
      'bear-draw.composer:p1',
      JSON.stringify({
        v: 1,
        text: '把这几张做成一套',
        refs: [
          { id: 'i-n1', w: 10, h: 10, nodeId: 'n1', label: '首图' },
          { id: 'u-gone', w: 10, h: 10, label: '删了' },
          { id: 'i-n9', w: 10, h: 10, nodeId: 'n9', label: '移走' },
        ],
      })
    )
    open()
    await waitFor(() => expect(labels()).toEqual(['@首图']))
    expect(toast).toHaveBeenCalledTimes(1)
    vi.mocked(getImageBlob).mockImplementation(async () => new Blob(['x']))
  })

  /** A stored picture that weighs `bytes`. */
  const weighing = (bytes: number) => {
    const blob = new Blob(['x'])
    Object.defineProperty(blob, 'size', { value: bytes })
    return blob
  }
  const MiB = 1024 * 1024
  const TOO_LARGE =
    'Reference pictures can add up to at most 128 MiB; the last ones were not added'

  it('keeps pictures up to 128 MiB together; the ones past it are dropped and a toast says so', async () => {
    const sizes: Record<string, number> = {
      'u-0': 60 * MiB,
      'u-1': 60 * MiB,
      'u-2': 9 * MiB,
    }
    vi.mocked(getImageBlob).mockImplementation(async (id) =>
      weighing(sizes[id] ?? 1)
    )
    const { ref } = open()
    act(() => ref.current?.addRefs(pics))
    await waitFor(() => expect(labels()).toEqual(['@一', '@二']))
    expect(toast).toHaveBeenCalledWith(TOO_LARGE)

    // exactly 128 MiB together still fits
    sizes['u-3'] = 8 * MiB
    act(() => ref.current?.addRefs([{ id: 'u-3', w: 10, h: 10, label: '四' }]))
    await waitFor(() => expect(labels()).toEqual(['@一', '@二', '@四']))
    expect(toast).toHaveBeenCalledTimes(1)
    vi.mocked(getImageBlob).mockImplementation(async () => new Blob(['x']))
  })

  it('a saved box over 128 MiB comes back without the pictures past it', async () => {
    vi.mocked(getImageBlob).mockImplementation(async () => weighing(50 * MiB))
    sessionStorage.setItem(
      'bear-draw.composer:p1',
      JSON.stringify({ v: 1, text: '三张', refs: pics })
    )
    open()
    await waitFor(() => expect(labels()).toEqual(['@一', '@二']))
    expect(toast).toHaveBeenCalledWith(TOO_LARGE)
    vi.mocked(getImageBlob).mockImplementation(async () => new Blob(['x']))
  })

  it('waits for the pictures to be weighed before it sends', async () => {
    let weighed: (blob: Blob) => void = () => {}
    vi.mocked(getImageBlob).mockImplementation(
      () => new Promise<Blob>((resolve) => (weighed = resolve))
    )
    const { ref, box, onSend, user } = open()
    await user.type(box, '用这张图')
    act(() => ref.current?.addRefs([pics[0]]))
    await user.keyboard('{Enter}')
    expect(onSend).not.toHaveBeenCalled()

    await act(async () => weighed(new Blob(['x'])))
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledWith({ text: '用这张图', refs: [pics[0]] })
    vi.mocked(getImageBlob).mockImplementation(async () => new Blob(['x']))
  })

  it('waits for pictures still being stored before it sends', async () => {
    let done: (list: Attachment[]) => void = () => {}
    const pending = new Promise<Attachment[]>((resolve) => (done = resolve))
    vi.mocked(storeAttachments).mockReturnValueOnce(pending)
    const { ref, box, onSend, user } = open()
    await user.type(box, '用这张图')
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    act(() => ref.current?.addFiles([file]))
    await user.keyboard('{Enter}')
    expect(onSend).not.toHaveBeenCalled()

    await act(async () => done([{ id: 'u-new', w: 10, h: 10 }]))
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledWith({
      text: '用这张图',
      refs: [{ id: 'u-new', w: 10, h: 10 }],
    })
  })
})

/*
 * The home page's box keeps what is written in it for this tab: a skill's
 * page shown over the whole page and closed again comes back to it; a sent
 * message empties it.
 */
describe('the home page’s box', () => {
  const pics: Attachment[] = [{ id: 'u-home', w: 100, h: 100, label: '杯子' }]

  it('keeps the skill, the text and the pictures when the home page comes back', async () => {
    const first = setup('home')
    act(() => first.ref.current?.setSkill('taobao-main-set'))
    await first.user.type(first.box, '给保温杯做主图')
    act(() => first.ref.current?.addRefs(pics))
    cleanup()

    const { box } = setup('home')
    expect(box).toHaveValue('给保温杯做主图')
    expect(screen.getByText('淘宝主图套图')).toBeVisible()
    expect(screen.getByText('@杯子')).toBeVisible()
  })

  it('is empty again once the message is sent', async () => {
    const first = setup('home')
    await first.user.type(first.box, '一只小熊')
    await first.user.keyboard('{Enter}')
    expect(first.onSend).toHaveBeenCalledTimes(1)
    cleanup()

    expect(setup('home').box).toHaveValue('')
  })
})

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
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type ReactElement, useMemo } from 'react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { putImage } from '@/features/draw/lib/storage'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { StartDialog } from '../components/start/start-dialog'
import { StartForm } from '../components/start/start-form'
import { skillSpec } from '../components/start/start-spec'
import { useStartForm } from '../components/start/use-start-form'
import type { GalleryItem } from '../data/gallery'
import { writeStartDraft } from '../lib/start-draft'
import { startProject } from '../lib/start-project'
import type { Attachment, Skill } from '../types'
import { fakeIdb } from './fake-idb'

/*
 * The 开始制作 form (H-19, H-21, H-27, H-28), after the behaviour part of
 * the replica's home-showcase-browser: what is filled in is there again
 * when the form comes back; while it is sent the form is read-only and
 * its window does not close; once the project is made, its draft is gone.
 */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))
vi.mock('../lib/start-project', () => ({ startProject: vi.fn() }))
vi.mock('../lib/engine', async (original) => ({
  ...(await original<typeof import('../lib/engine')>()),
  storeAttachments: vi.fn(async (files: File[]): Promise<Attachment[]> =>
    files.map((f) => ({ id: `img-${f.name}`, w: 600, h: 800, name: f.name }))
  ),
}))
// thumbnails are read from IndexedDB; this test follows the form
vi.mock('@/features/draw/hooks/use-image-url', () => ({
  useImageUrl: () => undefined,
}))

const idb = fakeIdb()
vi.stubGlobal('indexedDB', idb.indexedDB)
const UID = 7

const skill = {
  id: 'taobao-main-set',
  name: '淘宝主图套图',
  deliverables: [
    { label: '主图', ratio: '1:1', size: '800×800' },
    { label: '卖点图', ratio: '1:1', size: '800×800' },
  ],
  questions: [
    { q: '风格', multi: true, options: ['简约', '国潮'], other: true },
  ],
} as unknown as Skill

const portrait = {
  id: 'g2',
  title: '复古写真',
  category: '写真',
  needsPhoto: true,
  ratio: '3:4',
  prompt: '把照片变成复古写真',
  template: null,
  promptAlt: null,
  inputHint: '一张正脸照片',
  author: { name: 'someone', url: null },
  post: '',
  repo: 'a/b',
  repoUrl: '',
  url: '',
  license: 'MIT',
  modelOrigin: 'gpt-image-2.5',
  cover: '/s.webp',
  coverSmall: '/xs.webp',
  coverLarge: '/l.webp',
  before: null,
  beforeLarge: null,
  more: [],
  why: '',
  w: 600,
  h: 800,
} as unknown as GalleryItem

function onDraw(Page: () => ReactElement) {
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: Page,
    validateSearch: (s: Record<string, unknown>) => ({
      p: typeof s.p === 'string' ? s.p : undefined,
    }),
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: ['/draw'] }),
  })
  return { router, ...render(<RouterProvider router={router} />) }
}

function SkillForm() {
  // labels are read in the language shown, so the spec is made in render
  const spec = useMemo(() => skillSpec(skill), [])
  const form = useStartForm(spec)
  return <StartForm form={form} />
}

const fileInput = () => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')
  if (!input) throw new Error('no file input')
  return input
}
const png = (name: string) => new File(['x'], name, { type: 'image/png' })

beforeEach(() => {
  idb.clear()
  sessionStorage.clear()
  vi.mocked(startProject).mockReset()
  vi.mocked(toast).mockClear()
  useBearDrawStore.setState({ uid: UID, ideaFavorites: [] })
})

describe('the 开始制作 form', () => {
  test('closed and opened again, its answers, options and pictures are all there', async () => {
    const user = userEvent.setup()
    const first = onDraw(SkillForm)

    await user.click(await screen.findByRole('button', { name: '国潮' }))
    await user.click(screen.getByRole('button', { name: 'Other' }))
    await user.type(
      screen.getByRole('textbox', { name: '风格: other' }),
      '赛博朋克'
    )
    await user.click(screen.getByRole('button', { name: /卖点图/ }))
    await user.type(screen.getByLabelText('More details'), '保温杯')
    await user.upload(fileInput(), [png('cup.png')])
    await screen.findByRole('button', { name: 'Remove picture' })
    first.unmount()

    onDraw(SkillForm)
    expect(await screen.findByRole('button', { name: '国潮' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: '简约' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    expect(screen.getByRole('textbox', { name: '风格: other' })).toHaveValue(
      '赛博朋克'
    )
    expect(screen.getByRole('button', { name: /卖点图/ })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    expect(screen.getByLabelText('More details')).toHaveValue('保温杯')
    expect(
      screen.getAllByRole('button', { name: 'Remove picture' })
    ).toHaveLength(1)
  })

  test('opened again after one of its pictures was deleted: that picture is gone, said once', async () => {
    await putImage(UID, 'img-kept', new Blob(['x'], { type: 'image/png' }))
    writeStartDraft(
      UID,
      { kind: 'skill', id: skill.id },
      {
        v: 1,
        values: {},
        picks: {},
        files: [
          { id: 'img-kept', w: 600, h: 800, name: 'kept.png' },
          { id: 'img-deleted', w: 600, h: 800, name: 'deleted.png' },
        ],
      }
    )
    onDraw(SkillForm)
    await waitFor(() =>
      expect(
        screen.getAllByRole('button', { name: 'Remove picture' })
      ).toHaveLength(1)
    )
    expect(toast).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith(
      'Some pictures are no longer in this browser'
    )
    expect(
      sessionStorage.getItem(`bear-draw.start.${UID}:skill:${skill.id}`)
    ).not.toContain('img-deleted')
  })

  test('the last deliverable cannot be unticked', async () => {
    const user = userEvent.setup()
    onDraw(SkillForm)
    await user.click(await screen.findByRole('button', { name: /主图/ }))
    await user.click(screen.getByRole('button', { name: /卖点图/ }))
    expect(screen.getByRole('button', { name: /卖点图/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })
})

describe('an idea’s window', () => {
  function IdeaWindow(props: { onClose: () => void }) {
    return (
      <StartDialog
        item={portrait}
        open
        prev={null}
        next={null}
        onStep={vi.fn()}
        onClose={props.onClose}
        finalFocus={() => null}
      />
    )
  }

  test('its photo is required; while it is sent the form is read-only and the window stays; then the draft is gone and the project opens', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    let made: (id: string | null) => void = () => {}
    vi.mocked(startProject).mockImplementation(
      () =>
        new Promise((resolve) => {
          made = resolve
        })
    )
    const { router } = onDraw(() => <IdeaWindow onClose={onClose} />)
    const go = await screen.findByRole('button', { name: 'Start making' })
    expect(go).toBeDisabled()

    await user.upload(fileInput(), [png('me.png')])
    await waitFor(() => expect(go).toBeEnabled())
    const key = `bear-draw.start.${UID}:idea:g2`
    expect(sessionStorage.getItem(key)).toContain('img-me.png')

    await user.click(go)
    await waitFor(() => expect(startProject).toHaveBeenCalledTimes(1))
    expect(vi.mocked(startProject).mock.calls[0][0]).toMatchObject({
      title: '复古写真',
      draft: { text: '把照片变成复古写真', ratio: '3:4' },
      pictures: [{ id: 'img-me.png' }],
    })
    expect(screen.getByLabelText('More details')).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Remove picture' })
    ).toBeDisabled()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).not.toHaveBeenCalled()

    made('p-new')
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ p: 'p-new' })
    )
    expect(sessionStorage.getItem(key)).toBeNull()
  })

  test('when the project cannot be made the form can be changed again and keeps its draft', async () => {
    const user = userEvent.setup()
    vi.mocked(startProject).mockResolvedValue(null)
    onDraw(() => <IdeaWindow onClose={vi.fn()} />)
    const go = await screen.findByRole('button', { name: 'Start making' })
    await user.upload(fileInput(), [png('me.png')])
    await waitFor(() => expect(go).toBeEnabled())
    await user.click(go)
    await waitFor(() =>
      expect(screen.getByLabelText('More details')).toBeEnabled()
    )
    expect(sessionStorage.getItem(`bear-draw.start.${UID}:idea:g2`)).not.toBe(
      null
    )
  })

  test('closes with Esc when nothing is under way', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    onDraw(() => <IdeaWindow onClose={onClose} />)
    await screen.findByRole('button', { name: 'Start making' })
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

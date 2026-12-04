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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { ImportSkillDialog } from '../components/dialogs/import-skill-dialog'
import { MAX_FILE_BYTES } from '../lib/skill-import'
import { zipBytes } from '../lib/zip'

/** Starts a --- header and never closes it. */
const BROKEN = '---\nname: x'

function renderDialog() {
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: () => <ImportSkillDialog open onOpenChange={vi.fn()} />,
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: ['/draw'] }),
  })
  render(<RouterProvider router={router} />)
}

const box = () => screen.findByRole('textbox', { name: 'SKILL.md text' })
const errorBox = () =>
  screen.queryByText('This does not read as a SKILL.md')?.closest('[id]') ??
  null

afterEach(() => {
  useBearDrawStore.setState({ mySkills: [] })
})

describe('导入技能 errors', () => {
  it('says nothing while the text is being typed, only after leaving the box', async () => {
    const user = userEvent.setup()
    renderDialog()
    const ta = await box()
    await user.click(ta)
    await user.paste(BROKEN)
    expect(errorBox()).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(ta).toHaveAttribute('aria-invalid', 'false')

    await user.tab()
    const error = errorBox()
    expect(error).toHaveAttribute('role', 'status')
    expect(ta).toHaveAttribute('aria-invalid', 'true')
    expect(ta).toHaveAccessibleDescription(
      expect.stringContaining('the --- header at the top is not closed')
    )
  })

  it('takes the error away again as soon as the text is changed', async () => {
    const user = userEvent.setup()
    renderDialog()
    const ta = await box()
    await user.click(ta)
    await user.paste(BROKEN)
    await user.tab()
    expect(errorBox()).not.toBeNull()

    await user.type(ta, 'y')
    expect(errorBox()).toBeNull()
    expect(ta).toHaveAttribute('aria-invalid', 'false')
  })

  it('a failed import shows the error and puts the focus in the box', async () => {
    const user = userEvent.setup()
    renderDialog()
    const ta = await box()
    fireEvent.change(ta, { target: { value: BROKEN } })
    await user.click(
      screen.getByRole('button', { name: 'Import to My skills' })
    )
    expect(errorBox()).not.toBeNull()
    expect(document.activeElement).toBe(ta)
    expect(useBearDrawStore.getState().mySkills).toEqual([])
  })

  it('does not read a file that is too big, and says so at once', async () => {
    renderDialog()
    await box()
    const file = new File(['# big'], 'SKILL.md', { type: 'text/markdown' })
    Object.defineProperty(file, 'size', { value: MAX_FILE_BYTES + 1 })
    const read = vi.spyOn(file, 'text')
    const input = document.querySelector<HTMLInputElement>('input[type=file]')
    if (!input) throw new Error('no file input')

    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() =>
      expect(
        screen.getByText('Not a SKILL.md: the file is larger than 200 KB')
      ).toBeTruthy()
    )
    expect(read).not.toHaveBeenCalled()
    expect(await box()).toHaveValue('')
  })
})

/*
 * 导入技能 from a ZIP or a folder (S-23, S-25): the one SKILL.md in it is
 * read; its name is the front matter's, else the folder's.
 */
describe('导入技能 from a ZIP or a folder', () => {
  const enc = new TextEncoder()
  const fileInput = (name: string) => {
    const input = screen.getByLabelText<HTMLInputElement>(name)
    if (input.type !== 'file') throw new Error('not a file input')
    return input
  }
  // the SKILL.md's text is in the box once it is read
  const filled = () =>
    waitFor(async () => expect(await box()).not.toHaveValue(''))
  const importIt = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      screen.getByRole('button', { name: 'Import to My skills' })
    )
    return useBearDrawStore.getState().mySkills.map((s) => s.name)
  }

  it('imports the SKILL.md of a ZIP under its front matter name', async () => {
    const user = userEvent.setup()
    renderDialog()
    await box()
    const zip = new File(
      [
        zipBytes([
          { name: 'demo/notes.txt', data: enc.encode('x') },
          {
            name: 'demo/SKILL.md',
            data: enc.encode('---\nname: 春季上新\n---\n\n画一张海报。'),
          },
        ]),
      ],
      'demo.zip',
      { type: 'application/zip' }
    )
    fireEvent.change(fileInput('SKILL.md or ZIP file'), {
      target: { files: [zip] },
    })
    await filled()
    expect(await importIt(user)).toEqual(['春季上新'])
  })

  it('names a ZIP’s top-level SKILL.md without a name after the ZIP', async () => {
    const user = userEvent.setup()
    renderDialog()
    await box()
    const zip = new File(
      [
        zipBytes([
          { name: 'SKILL.md', data: enc.encode('画一张秋天的海报。') },
        ]),
      ],
      'autumn-poster.zip'
    )
    fireEvent.change(fileInput('SKILL.md or ZIP file'), {
      target: { files: [zip] },
    })
    await filled()
    expect(await importIt(user)).toEqual(['autumn-poster'])
  })

  /** A ZIP whose one entry is named `as` exactly (zipBytes would clean it). */
  const zipNamed = (as: string, text: string) => {
    const stand = enc.encode('x'.repeat(as.length))
    const out = zipBytes([
      { name: 'x'.repeat(as.length), data: enc.encode(text) },
    ])
    for (let i = 0; i + stand.length <= out.length; i++) {
      if (stand.every((b, j) => out[i + j] === b)) out.set(enc.encode(as), i)
    }
    return out
  }

  it.each([
    ['./SKILL.md', 'autumn-poster.zip', 'autumn-poster'],
    ['demo\\SKILL.md', 'win.zip', 'demo'],
  ])('reads a SKILL.md another tool named %s', async (path, file, name) => {
    const user = userEvent.setup()
    renderDialog()
    await box()
    const zip = new File([zipNamed(path, '画一张秋天的海报。')], file)
    fireEvent.change(fileInput('SKILL.md or ZIP file'), {
      target: { files: [zip] },
    })
    await filled()
    expect(await importIt(user)).toEqual([name])
  })

  it('imports a folder’s SKILL.md under the folder’s name', async () => {
    const user = userEvent.setup()
    renderDialog()
    await box()
    const inFolder = (path: string, text: string) => {
      const f = new File([text], path.split('/').at(-1) ?? path)
      Object.defineProperty(f, 'webkitRelativePath', { value: path })
      return f
    }
    fireEvent.change(fileInput('Skill folder'), {
      target: {
        files: [
          inFolder('spring-poster/README.md', '# 说明'),
          inFolder('spring-poster/SKILL.md', '画一张春天的海报。'),
        ],
      },
    })
    await filled()
    expect(await importIt(user)).toEqual(['spring-poster'])
  })

  it('says so when a folder has no SKILL.md, and imports nothing', async () => {
    const user = userEvent.setup()
    renderDialog()
    await box()
    const f = new File(['x'], 'a.txt')
    Object.defineProperty(f, 'webkitRelativePath', { value: 'stuff/a.txt' })
    fireEvent.change(fileInput('Skill folder'), { target: { files: [f] } })
    expect(
      await screen.findByText(
        'Pick a folder or ZIP with exactly one SKILL.md in it'
      )
    ).toBeInTheDocument()
    // it is the file that could not be read, not a text that is wrong
    expect(screen.getByText('Could not read the file')).toBeInTheDocument()
    expect(screen.queryByText('This does not read as a SKILL.md')).toBeNull()
    expect(await importIt(user)).toEqual([])
  })
})

describe('导入技能 while a file is being read', () => {
  it('selecting a new folder invalidates the old import', async () => {
    renderDialog()
    const ta = await box()
    fireEvent.change(ta, {
      target: { value: '# Old skill\nDo the old thing.' },
    })
    const file = new File(['# New skill\nDo the new thing.'], 'SKILL.md')
    Object.defineProperty(file, 'webkitRelativePath', {
      value: 'new/SKILL.md',
    })
    let finish!: (value: string) => void
    vi.spyOn(file, 'text').mockImplementation(
      () =>
        new Promise((r) => {
          finish = r
        })
    )
    fireEvent.change(screen.getByLabelText('Skill folder'), {
      target: { files: [file] },
    })
    await waitFor(() => expect(finish).toBeDefined())
    fireEvent.click(screen.getByRole('button', { name: 'Import to My skills' }))
    finish('# New skill\nDo the new thing.')
    await waitFor(() =>
      expect(ta).toHaveValue('# New skill\nDo the new thing.')
    )
    expect(useBearDrawStore.getState().mySkills.map((x) => x.name)).toEqual([])
  })

  it('a slow file finishing after a newer choice is dropped', async () => {
    const user = userEvent.setup()
    renderDialog()
    const ta = await box()
    const slow = new File(['# Slow skill\nOld.'], 'slow.md')
    let finish!: (value: string) => void
    vi.spyOn(slow, 'text').mockImplementation(
      () =>
        new Promise((r) => {
          finish = r
        })
    )
    fireEvent.change(screen.getByLabelText('SKILL.md or ZIP file'), {
      target: { files: [slow] },
    })
    await waitFor(() => expect(finish).toBeDefined())
    fireEvent.change(ta, { target: { value: '# Typed skill\nNew.' } })
    finish('# Slow skill\nOld.')
    await new Promise((r) => setTimeout(r, 20))
    expect(ta).toHaveValue('# Typed skill\nNew.')

    await user.click(
      screen.getByRole('button', { name: 'Import to My skills' })
    )
    expect(useBearDrawStore.getState().mySkills.map((x) => x.name)).toEqual([
      'Typed skill',
    ])
  })
})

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
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { NewSkillDialog } from '../components/dialogs/new-skill-dialog'
import { buildSkillMd, yamlValue } from '../components/dialogs/skill-md-text'
import { SkillPage } from '../components/library/skill-page'
import { parseSkillMd } from '../lib/skill-import'
import { parseFrontmatter } from '../lib/skill-text'

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}))

function onDraw(node: () => ReactNode) {
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: node,
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: ['/draw'] }),
  })
  return render(<RouterProvider router={router} />)
}

afterEach(() => {
  useBearDrawStore.setState({ mySkills: [] })
  sessionStorage.clear()
})

describe('yamlValue', () => {
  it('leaves plain one-line values unquoted', () => {
    expect(yamlValue('我家店铺的上新海报')).toBe('我家店铺的上新海报')
  })

  it('quotes values YAML would misread and folds line breaks', () => {
    expect(yamlValue('做海报: 双11')).toBe("'做海报: 双11'")
    expect(yamlValue("it's: here")).toBe('"it\'s: here"')
    expect(yamlValue('  第一行\n第二行 ')).toBe('第一行 第二行')
    expect(yamlValue('')).toBe("''")
  })
})

describe('buildSkillMd', () => {
  it('writes a SKILL.md that reads back with the same name and description', () => {
    const text = buildSkillMd({
      name: '上新海报: 双11',
      description: '给店铺做上新海报',
      instructions: '## 出哪几张\n1. 首图 1:1\n',
    })
    expect(text).toBe(
      "---\nname: '上新海报: 双11'\ndescription: 给店铺做上新海报\n---\n\n## 出哪几张\n1. 首图 1:1\n"
    )
    const skill = parseSkillMd(text)
    expect(skill.name).toBe('上新海报: 双11')
    expect(skill.description).toBe('给店铺做上新海报')
    expect(skill.mine).toBe(true)
  })

  it('drops a header pasted into the instructions (另存为 a built-in skill)', () => {
    const text = buildSkillMd({
      name: '主图（我的版本）',
      description: '',
      instructions:
        '---\nname: taobao-main-set\ndescription: old\n---\n\n# 主图\n正文',
    })
    expect(text).toBe(
      "---\nname: 主图（我的版本）\ndescription: ''\n---\n\n# 主图\n正文\n"
    )
    expect(parseSkillMd(text).name).toBe('主图（我的版本）')
  })
})

describe('the three notes (S-19, S-21)', () => {
  it('writes the ones given into the front matter, which reads them back', () => {
    const text = buildSkillMd({
      name: '上新海报',
      description: '',
      instructions: '# 做法\n正文',
      scenario: '店里上新: 大促之前',
      usage: '  发一张商品照片\n再说卖点 ',
      output: '',
    })
    expect(text).toBe(
      "---\nname: 上新海报\ndescription: ''\nscenario: '店里上新: 大促之前'\nusage: 发一张商品照片 再说卖点\n---\n\n# 做法\n正文\n"
    )
    expect(parseFrontmatter(text)).toEqual({
      name: '上新海报',
      scenario: '店里上新: 大促之前',
      usage: '发一张商品照片 再说卖点',
      body: '# 做法\n正文\n',
    })
  })
})

/*
 * After the replica's skills.test.mjs, “custom skills require a title and
 * an instruction, and trim input”.
 */
describe('新建技能', () => {
  const saved = () => useBearDrawStore.getState().mySkills

  it('needs a name and something to do, and trims what is typed', async () => {
    const user = userEvent.setup()
    onDraw(() => <NewSkillDialog open onOpenChange={vi.fn()} />)
    const save = await screen.findByRole('button', { name: 'Save' })
    const body = screen.getByRole('textbox', {
      name: 'How to do it (SKILL.md)',
    })
    // only the name and the text are marked as needed
    expect(screen.getByRole('textbox', { name: 'Skill name' })).toBeRequired()
    expect(body).toBeRequired()
    expect(screen.getByLabelText('When to use it')).not.toBeRequired()

    await user.click(save)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Give the skill a name first'
    )
    expect(saved()).toEqual([])

    await user.type(
      screen.getByRole('textbox', { name: 'Skill name' }),
      '  春季上新 '
    )
    await user.clear(body)
    await user.type(body, '   ')
    await user.click(save)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Write what the skill does first'
    )
    expect(document.activeElement).toBe(body)
    expect(saved()).toEqual([])

    await user.type(body, '画一张春天的海报。')
    await user.type(screen.getByLabelText('When to use it'), '店里上新')
    await user.type(screen.getByLabelText('What it makes'), '一张主图')
    await user.click(save)
    expect(saved().map((s) => s.name)).toEqual(['春季上新'])
  })

  it('shows the notes it was saved with on its page', async () => {
    const user = userEvent.setup()
    const dialog = onDraw(() => <NewSkillDialog open onOpenChange={vi.fn()} />)
    await user.type(
      await screen.findByRole('textbox', { name: 'Skill name' }),
      '春季上新'
    )
    await user.type(screen.getByLabelText('When to use it'), '店里上新')
    await user.type(screen.getByLabelText('How to use it'), '发商品照片')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    dialog.unmount()

    const [skill] = useBearDrawStore.getState().mySkills
    onDraw(() => (
      <SkillPage skill={{ ...skill, mine: true }} onClose={vi.fn()} />
    ))
    const scenario = await screen.findByRole('heading', {
      name: 'When to use it',
    })
    expect(scenario.parentElement).toHaveTextContent('店里上新')
    const usage = screen.getByRole('heading', { name: 'How to use it' })
    expect(
      within(usage.parentElement as HTMLElement).getByText('发商品照片')
    ).toBeInTheDocument()
    // no 输出内容 was given
    expect(screen.queryByRole('heading', { name: 'What it makes' })).toBeNull()
  })
})

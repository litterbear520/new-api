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
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import {
  SavePicture,
  SaveSheet,
  type SaveTarget,
} from '../components/save-sheet'
import type { PackScene } from '../scene/pack.js'

const NAMES = ['封面', '总调用', '年度称号', '封底']
const PLACES = ['cover', 0, 6, 'end'] as const

function sheet(
  over: {
    saving?: SaveTarget | null
    saved?: SaveTarget | null
    under?: boolean
  } = {}
) {
  const scene = {
    faces: () =>
      NAMES.map((name, k) => ({
        target: PLACES[k],
        name,
        src: `face-${k}`,
        key: `t${PLACES[k]}`,
      })),
    nineFaces: () =>
      ['ncover', 'n6', 'n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'nend'].map(
        (key) => ({
          name: key,
          src: `nine-${key}`,
          key,
        })
      ),
    poster: vi.fn(async () => 'blob:poster'),
  } as unknown as PackScene
  const onSave = vi.fn()
  const onClose = vi.fn()
  render(
    <SaveSheet
      scene={scene}
      saving={over.saving ?? null}
      saved={over.saved ?? null}
      under={over.under ?? false}
      onSave={onSave}
      onClose={onClose}
    />
  )
  return { onSave, onClose }
}

afterEach(cleanup)

describe('保存图片', () => {
  test('offers the three sets and then each single picture by its name', () => {
    sheet()
    const dialog = screen.getByRole('dialog', { name: '保存图片' })
    const tiles = [...dialog.querySelectorAll('.sv-tile')]
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      '全套合图',
      '九宫格',
      '九宫格合图',
      ...NAMES,
    ])
    expect(document.activeElement).toBe(tiles[0])
  })

  test('each card picture carries its key, for the scene to fill in a face drawn late', () => {
    sheet()
    const keys = [...document.querySelectorAll('.sv-tile img')].map((img) =>
      img.getAttribute('data-k')
    )
    const nine = ['ncover', 'n6', 'n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'nend']
    const single = ['tcover', 't0', 't6', 'tend']
    expect(keys).toEqual([null, ...nine, ...nine, ...single])
  })

  test('the nine of a post show in their order on both of their tiles, the cover first and the closing plate last', () => {
    sheet()
    for (const name of ['九宫格', '九宫格合图']) {
      const nine = screen.getByRole('button', { name })
      const shown = [...nine.querySelectorAll('img')].map((img) =>
        img.getAttribute('src')
      )
      expect(shown).toHaveLength(9)
      expect(shown[0]).toBe('nine-ncover')
      expect(shown[1]).toBe('nine-n6')
      expect(shown[8]).toBe('nine-nend')
    }
  })

  test('a press saves that card, and the sheet stays for the next', () => {
    const { onSave, onClose } = sheet()
    fireEvent.click(screen.getByRole('button', { name: '总调用' }))
    expect(onSave).toHaveBeenLastCalledWith(0)
    fireEvent.click(screen.getByRole('button', { name: '年度称号' }))
    expect(onSave).toHaveBeenLastCalledWith(6)
    fireEvent.click(screen.getByRole('button', { name: '封面' }))
    expect(onSave).toHaveBeenLastCalledWith('cover')
    fireEvent.click(screen.getByRole('button', { name: '封底' }))
    expect(onSave).toHaveBeenLastCalledWith('end')
    fireEvent.click(screen.getByRole('button', { name: '全套合图' }))
    expect(onSave).toHaveBeenLastCalledWith('all')
    fireEvent.click(screen.getByRole('button', { name: '九宫格' }))
    expect(onSave).toHaveBeenLastCalledWith('nine')
    fireEvent.click(screen.getByRole('button', { name: '九宫格合图' }))
    expect(onSave).toHaveBeenLastCalledWith('grid')
    expect(onClose).not.toHaveBeenCalled()
  })

  test('the poster tile shows the poster once it is drawn', async () => {
    sheet()
    const tile = screen.getByRole('button', { name: '全套合图' })
    await vi.waitFor(() =>
      expect(tile.querySelector('img')?.getAttribute('src')).toBe('blob:poster')
    )
  })

  test('nothing else can be saved while one picture is being made, and the focus stays', () => {
    const { onSave } = sheet({ saving: 0 })
    const busy = screen.getByRole('button', { name: '总调用' })
    expect(busy.getAttribute('aria-busy')).toBe('true')
    for (const name of ['总调用', '封面', '全套合图', '九宫格', '九宫格合图']) {
      const tile = screen.getByRole('button', { name })
      expect(tile.getAttribute('aria-disabled')).toBe('true')
      // a disabled button would drop the keyboard's focus
      expect(tile).not.toBeDisabled()
      fireEvent.click(tile)
    }
    expect(onSave).not.toHaveBeenCalled()
  })

  test('the tile of the picture just saved says 已保存', () => {
    sheet({ saved: 'end' })
    const tiles = [...document.querySelectorAll('.sv-tile')]
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      '全套合图',
      '九宫格',
      '九宫格合图',
      '封面',
      '总调用',
      '年度称号',
      '已保存',
    ])
  })

  test('关闭 is inside the dialog, and closes it', () => {
    const { onClose } = sheet()
    const dialog = screen.getByRole('dialog')
    const close = screen.getByRole('button', { name: '关闭' })
    expect(dialog.contains(close)).toBe(true)
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('Escape closes it wherever the focus is, and the page under it does not hear the key', () => {
    const { onClose } = sheet()
    const heard = vi.fn()
    window.addEventListener('keydown', heard)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    window.removeEventListener('keydown', heard)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(heard).not.toHaveBeenCalled()
  })

  test('under a shown picture it is out of reach and leaves Escape to the picture', () => {
    const { onClose } = sheet({ under: true })
    expect(document.querySelector('.sv')?.hasAttribute('inert')).toBe(true)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('长按保存', () => {
  test('the nine of a post show one under another, each to press long', () => {
    const names = ['封面', '总调用', '主力模型']
    render(
      <SavePicture
        pictures={names.map((name) => ({ src: `data:,${name}`, name }))}
        onClose={vi.fn()}
      />
    )
    const list = document.querySelector('.sp-many')
    expect(
      [...(list?.querySelectorAll('img') ?? [])].map((img) =>
        img.getAttribute('alt')
      )
    ).toEqual(names)
  })

  test('shows the picture by its name, with the focus on 关闭', () => {
    render(
      <SavePicture
        pictures={[{ src: 'data:image/jpeg;base64,AA', name: '主力模型' }]}
        onClose={vi.fn()}
      />
    )
    const dialog = screen.getByRole('dialog', { name: '长按保存' })
    const img = screen.getByRole('img', { name: '主力模型' })
    expect(dialog.contains(img)).toBe(true)
    expect(img.getAttribute('src')).toBe('data:image/jpeg;base64,AA')
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: '关闭' })
    )
  })

  test('the focus comes back to what opened it', () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const shown = render(
      <SavePicture
        pictures={[{ src: 'data:,', name: '总调用' }]}
        onClose={vi.fn()}
      />
    )
    expect(document.activeElement).not.toBe(opener)
    shown.unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  test('Escape, 关闭 and a press beside the picture close it; a press on the picture does not', () => {
    const onClose = vi.fn()
    render(
      <SavePicture
        pictures={[{ src: 'data:,', name: '总调用' }]}
        onClose={onClose}
      />
    )
    fireEvent.click(screen.getByRole('img'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    fireEvent.click(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})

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

const NAMES = ['年度称号', '总调用', '主力模型']
const PLACES = [6, 0, 1]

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
        i: PLACES[k],
        name,
        src: `face-${k}`,
        key: `f${PLACES[k]}`,
      })),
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
  test('offers the poster of all seven and then each card by its name', () => {
    sheet()
    const dialog = screen.getByRole('dialog', { name: '保存图片' })
    const tiles = [...dialog.querySelectorAll('.sv-tile')]
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      '全套七张',
      ...NAMES,
    ])
    expect(document.activeElement).toBe(tiles[0])
  })

  test('each card picture carries its key, for the scene to fill in a face drawn late', () => {
    sheet()
    const keys = [...document.querySelectorAll('.sv-tile img')].map((img) =>
      img.getAttribute('data-k')
    )
    expect(keys).toEqual([null, 'f6', 'f0', 'f1'])
  })

  test('a press saves that card, and the sheet stays for the next', () => {
    const { onSave, onClose } = sheet()
    fireEvent.click(screen.getByRole('button', { name: '主力模型' }))
    expect(onSave).toHaveBeenLastCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: '年度称号' }))
    expect(onSave).toHaveBeenLastCalledWith(6)
    fireEvent.click(screen.getByRole('button', { name: '全套七张' }))
    expect(onSave).toHaveBeenLastCalledWith('all')
    expect(onClose).not.toHaveBeenCalled()
  })

  test('the poster tile shows the poster once it is drawn', async () => {
    sheet()
    const tile = screen.getByRole('button', { name: '全套七张' })
    await vi.waitFor(() =>
      expect(tile.querySelector('img')?.getAttribute('src')).toBe('blob:poster')
    )
  })

  test('nothing else can be saved while one picture is being made, and the focus stays', () => {
    const { onSave } = sheet({ saving: 0 })
    const busy = screen.getByRole('button', { name: '总调用' })
    expect(busy.getAttribute('aria-busy')).toBe('true')
    for (const name of ['总调用', '主力模型', '全套七张']) {
      const tile = screen.getByRole('button', { name })
      expect(tile.getAttribute('aria-disabled')).toBe('true')
      // a disabled button would drop the keyboard's focus
      expect(tile).not.toBeDisabled()
      fireEvent.click(tile)
    }
    expect(onSave).not.toHaveBeenCalled()
  })

  test('the tile of the picture just saved says 已保存', () => {
    sheet({ saved: 1 })
    const tiles = [...document.querySelectorAll('.sv-tile')]
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      '全套七张',
      '年度称号',
      '总调用',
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
  test('shows the picture by its name, with the focus on 关闭', () => {
    render(
      <SavePicture
        src='data:image/png;base64,AA'
        name='主力模型'
        onClose={vi.fn()}
      />
    )
    const dialog = screen.getByRole('dialog', { name: '长按保存' })
    const img = screen.getByRole('img', { name: '主力模型' })
    expect(dialog.contains(img)).toBe(true)
    expect(img.getAttribute('src')).toBe('data:image/png;base64,AA')
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: '关闭' })
    )
  })

  test('the focus comes back to what opened it', () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const shown = render(
      <SavePicture src='data:,' name='总调用' onClose={vi.fn()} />
    )
    expect(document.activeElement).not.toBe(opener)
    shown.unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  test('Escape, 关闭 and a press beside the picture close it; a press on the picture does not', () => {
    const onClose = vi.fn()
    render(<SavePicture src='data:,' name='总调用' onClose={onClose} />)
    fireEvent.click(screen.getByRole('img'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    fireEvent.click(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})

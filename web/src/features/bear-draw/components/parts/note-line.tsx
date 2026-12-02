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
import type { NoteLine } from '../../lib/canvas/types'
import { noteText } from './failure-text'

/** One line of a failure's note; its link (the usage log) opens a new tab. */
export function NoteLineText(props: { line: NoteLine }) {
  const l = props.line
  if (typeof l === 'string') return l
  return (
    <>
      {l.before}
      <a className='bd-log-link' href={l.href} target='_blank' rel='noopener'>
        {l.link}
      </a>
      {l.after}
    </>
  )
}

/** The note's lines one under another, as the 图像生成器 and its toast say it. */
export function NoteLines(props: { lines: readonly NoteLine[] }) {
  return props.lines.map((l) => (
    <span key={noteText(l)} className='bd-note-line'>
      <NoteLineText line={l} />
    </span>
  ))
}

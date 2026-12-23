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
import { cn } from '@/lib/utils'

/**
 * A Santa hat for the bear logo, on the logo's own 24-unit grid. Lay it over
 * the logo's box: it sits between the ears and rises 3 units above them.
 */
export function SantaHat(props: { className?: string }) {
  return (
    <svg
      viewBox='0 -3 24 27'
      aria-hidden='true'
      shapeRendering='crispEdges'
      className={cn(
        'pointer-events-none absolute inset-x-0 -top-[12.5%] h-[112.5%] w-full',
        props.className
      )}
    >
      <path
        fill='#D5362F'
        d='M9 2.25h6V4.5H9zM9.75.75h6v1.5h-6zM11.25-.75h6v1.5h-6zM14.25-2.25h4.5v1.5h-4.5z'
      />
      <path fill='#FBE9DA' d='M17.25-.75h3v3h-3zM8.25 4.5h7.5v1.9h-7.5z' />
    </svg>
  )
}

/** The gift box of the dialog's scene, small enough for the bar */
export function GiftMark(props: { className?: string }) {
  return (
    <svg
      viewBox='0 0 21 19.5'
      aria-hidden='true'
      shapeRendering='crispEdges'
      className={props.className}
    >
      <path fill='#D5362F' d='M1.5 7.5h18v12h-18z' />
      <path fill='#A9241F' d='M1.5 7.5h18V9h-18z' />
      <path fill='#E5544B' d='M0 3h21v4.5H0z' />
      <path fill='#F4BE3C' d='M9 3h3v16.5H9zM6 0h3v3H6zM12 0h3v3h-3z' />
      <path fill='#C98A1B' d='M9 1.5h3V3H9zM9 7.5h3V9H9z' />
    </svg>
  )
}

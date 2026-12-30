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

/* The bear's logo in its four brand colours (the paths of the A-3 logo pack) */
const LOGO = [
  [
    '#D97757',
    'M0 11.95H3V4.5H4.5V3H7.5V4.5H9V6H15V4.5H16.5V3H19.5V4.5H21V11.95H24V15.05H21V18.08H19.5V21H16.5V18.08H7.5V21H4.5V18.08H3V15.05H0Z',
  ],
  ['#EFA585', 'M4.5 4.5H7.5V6H4.5ZM16.5 4.5H19.5V6H16.5Z'],
  ['#FBE9DA', 'M9.75 11.95H14.25V15.05H9.75Z'],
  [
    '#1F1A17',
    'M6 9.1H7.488V11.95H6ZM10.875 11.95H13.125V13.3H10.875ZM16.51 9.1H18V11.95H16.51Z',
  ],
] as const

export function BrandMark() {
  return (
    <span aria-hidden='true'>
      <svg
        className='logo'
        xmlns='http://www.w3.org/2000/svg'
        viewBox='0 0 24 24'
        shapeRendering='crispEdges'
        aria-hidden='true'
      >
        {LOGO.map(([fill, d]) => (
          <path key={fill} d={d} fill={fill} />
        ))}
      </svg>
    </span>
  )
}

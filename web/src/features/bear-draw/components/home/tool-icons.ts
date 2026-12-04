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
  Box,
  Crop,
  Eraser,
  Layers,
  type LucideIcon,
  Maximize2,
  Move,
  PenLine,
  RotateCw,
  Scissors,
  Shirt,
  SlidersHorizontal,
  Type,
  WandSparkles,
  ZoomIn,
} from 'lucide-react'

import type { HomeToolId } from '../../lib/canvas/image-tools'

/** The home page's tool icons, from lucide (not the canvas's SVG strings). */
export const TOOL_ICONS: Record<HomeToolId, LucideIcon> = {
  removeBg: Scissors,
  upscale: ZoomIn,
  mockup: Shirt,
  erase: Eraser,
  crop: Crop,
  expand: Maximize2,
  adjust: SlidersHorizontal,
  editText: Type,
  angles: Box,
  vectorize: PenLine,
  moveObject: Move,
  transform: RotateCw,
  splitLayers: Layers,
  quick: WandSparkles,
}

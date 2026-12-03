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

import type { AdjustKey } from '../../types'
import type { SplitFailure } from '../layer-split'
import type { AdjustGroup } from '../scene/adjustments'
import { KIND_NAMES, type KindName } from '../scene/names'
import type { ImageToolId, PromptToolId } from './image-tools'

/**
 * Every piece of UI text the canvas shows. The page passes translated
 * strings (t(...)); the defaults are the English i18n keys.
 */
export type CanvasLabels = {
  canvas: string
  canvasTools: string
  pictureActions: string
  /** The toolbar's name when it is not a picture's. */
  objectActions: string
  select: string
  selectTip: string
  hand: string
  handTip: string
  mark: string
  markTip: string
  /** The creation tools, with their keys: "Text (T)". */
  text: string
  rect: string
  ellipse: string
  line: string
  frame: string
  /** A new object past the limit (MAX_ITEMS). */
  tooMany: string
  /** Commands on the selection (commands.ts). */
  group: string
  ungroup: string
  /** Several objects into a new auto frame (C-24). */
  arrange: string
  bringToFront: string
  bringForward: string
  sendBackward: string
  sendToBack: string
  lock: string
  unlock: string
  duplicate: string
  copy: string
  paste: string
  deleteFrame: string
  deleteFrameAll: string
  /** The box a turned text is typed in. */
  editText: string
  upload: string
  uploadTip: string
  /** 图像生成器 on the tools bar: its name, and its tip saying what it does. */
  generator: string
  generatorTip: string
  /** 我的素材 (C-55): its name and its tip. */
  assets: string
  assetsTip: string
  minimap: string
  /** 导出 (E-01, E-02, E-12): the tools bar's two buttons, then the dialog. */
  exportPng: string
  /** 导出 PNG's tip, with its keys (⌘E). */
  exportPngTip: (keys: string) => string
  exportMore: string
  /** Also the dialog's title when something is selected. */
  exportSelection: string
  /** The dialog's title and its button. */
  export: string
  fileFormat: string
  exporting: string
  /** 导出 PNG done: of the whole canvas, or of the selection. */
  exportedCanvas: string
  exportedSelection: string
  /** The dialog closed while its export runs. */
  exportGoesOn: string
  /** Nothing visible in what would be exported. */
  exportEmpty: string
  /** A picture could not be read, or the file could not be made. */
  exportFailed: string
  /** The format's code did not load. */
  exportLoadFailed: string
  /** Under the list, for the formats that need it. */
  exportNoteJpeg: string
  exportNotePages: string
  exportNoteSetLatest: string
  exportNoteSetPicked: string
  /** The file formats (lib/export/formats.ts), then 套图打包. */
  formatPng: string
  formatJpeg: string
  formatSvg: string
  formatHtml: string
  formatPdf: string
  formatPptx: string
  formatPptxEditable: string
  formatPsd: string
  formatSetZip: string
  /** What kind each object is, with the tool's key (lib/scene/names.ts). */
  kindNames: Record<KindName, string>
  background: string
  layers: string
  undo: string
  redo: string
  zoom: string
  dropHint: string
  edit: string
  cite: string
  compare: string
  compareSource: string
  download: string
  copyPrompt: string
  /** 实际生图提示词: what the image model was sent. */
  sentPrompt: string
  more: string
  retry: string
  delete: string
  exportSet: string
  viewSet: string
  rename: string
  untitled: string
  drawing: string
  failedNote: string
  /** Under a waiting picture: "Drawing · 1024 × 1024". */
  drawingSize: (size: string) => string
  failedSize: (size: string) => string
  /** Under a selected frame. */
  setCount: (count: number) => string
  selectedCount: (count: number) => string
  /** The name a copy of a picture gets: its place among the pictures. */
  pictureName: (n: number) => string
  /** Several objects selected, not all of them pictures. */
  selectedObjects: (count: number) => string
  markFirst: string
  thisPicture: string
  exitMark: string
  exitMarkTip: string
  markPickFirst: string
  markEmpty: string
  markEmptyBox: string
  markNote: string
  markNoteLabel: (n: number) => string
  markRemove: string
  markRemoveLabel: (n: number) => string
  clear: string
  markDone: string
  markUndo: string
  markShape: string
  markFree: string
  markBox: string
  noPrompt: string
  promptCopied: string
  copyFailed: string
  pickToCompare: string
  /** Picking a reference for the 图像生成器 (从画布选择). */
  pickReference: string
  deleteSet: string
  downloadCount: (count: number) => string
  viewThese: string
  viewLarger: string
  markWhat: string
  compareWith: string
  seconds: (count: number) => string
  /** The name shown for an image model id. */
  modelName: (id: string) => string
  fitAll: string
  zoom100: string
  zoomIn: string
  zoomOut: string
  fitSelection: string
  bothReady: string
  compareTitle: string
  slide: string
  sideBySide: string
  closeTip: string
  closeCompare: string
  slideHint: string
  escClose: string
  divider: string
  compareView: string
  /** The picture toolbar (image-bar.ts) and its tools. */
  quickEdit: string
  toolNames: Record<ImageToolId, string>
  /** What each of these tools puts into the chat's box (M-01 … M-07). */
  toolPrompts: Record<PromptToolId, string>
  /**
   * The tips of the tools that say more than their name: 改文字, 拆分图层,
   * and those that fill the chat's box (given the tool's name).
   */
  editTextTip: string
  splitLayersTip: string
  promptToolTip: (name: string) => string
  /** 快捷编辑 (M-20 … M-23): its box, its groups of words, its button. */
  quickEditHint: string
  quickPresets: ReadonlyArray<{ name: string; words: readonly string[] }>
  /** Between what is typed and a word picked. */
  quickJoin: string
  quickRun: string
  /** quickRun with what one picture is likely to cost. */
  quickRunCost: (cost: string) => string
  /** 改文字 (M-10 … M-13); its title is toolNames.editText. */
  pictureTextReading: string
  pictureTextNone: string
  /** The field of line n. */
  pictureTextLine: (n: number) => string
  /** Above the fields, once the words are read. */
  pictureTextNote: string
  /** In an emptied field. */
  pictureTextEmpty: string
  pictureTextReadAgain: string
  pictureTextApply: string
  pictureTextApplyCost: (cost: string) => string
  pictureTextTooLong: string
  /** 拆分图层 (M-30, M-33): while it works, how it went, its layers' names. */
  splitting: string
  splitDone: (count: number) => string
  /** Why the picture was kept as it is; error: anything else went wrong. */
  splitFailed: Record<SplitFailure | 'error', string>
  /** It stopped with nothing split: the picture or selection changed, or only looking. */
  splitStopped: { changed: string; readOnly: string }
  layerBackground: string
  layerSubject: (n: number) => string
  /** 合并图层 (M-34): the action, and the name of the picture it makes. */
  mergeLayers: string
  mergeTip: string
  merging: string
  merged: string
  mergeLocked: string
  mergeFailed: string
  moreObjectActions: string
  moreTools: string
  customizeTools: string
  customizeNote: string
  showToolNames: string
  restoreDefaults: string
  cancel: string
  save: string
  close: string
  toolbarPreview: string
  reorderHint: string
  unpin: (name: string) => string
  /** 翻转与旋转 (T-30, T-31). */
  backToTools: string
  rotation: string
  rotate90: string
  flipX: string
  flipY: string
  /** 裁剪 (T-10 … T-14). */
  cropRatio: string
  custom: string
  cropWidth: string
  cropHeight: string
  cropArea: string
  /** The crop form's confirm button. */
  apply: string
  /** 调色 (T-20 … T-27); its title is toolNames.adjust. */
  adjustReset: string
  adjustAuto: string
  adjustGroups: Record<AdjustGroup, string>
  adjustSliders: Record<AdjustKey, string>
  /** 矢量化 (T-40 … T-43); its title is toolNames.vectorize. */
  vectorizing: string
  vectorPaths: (n: number) => string
  vectorFailed: string
  colorCount: string
  downloadSvg: string
  vectorPreview: string
  /** After the name in the SVG's file name (项目名-矢量.svg). */
  vectorFile: string
}

export const DEFAULT_LABELS: CanvasLabels = {
  canvas: 'Canvas',
  canvasTools: 'Canvas tools',
  pictureActions: 'Picture actions',
  objectActions: 'Selected object tools',
  select: 'Select',
  selectTip: 'Select (V)',
  hand: 'Hand',
  handTip: 'Hand (H) · or hold Space and drag',
  mark: 'Circle',
  markTip: 'Circle (M) · circle what to change on the picture',
  text: 'Text (T)',
  rect: 'Rectangle (R)',
  ellipse: 'Ellipse (O)',
  line: 'Line (L)',
  frame: 'Frame (F)',
  tooMany: 'At most 1,000 objects',
  group: 'Group objects',
  ungroup: 'Ungroup',
  arrange: 'Auto arrange',
  bringToFront: 'Bring to front',
  bringForward: 'Bring forward',
  sendBackward: 'Send backward',
  sendToBack: 'Send to back',
  lock: 'Lock',
  unlock: 'Unlock',
  duplicate: 'Make a copy',
  copy: 'Copy',
  paste: 'Paste',
  deleteFrame: 'Delete frame',
  deleteFrameAll: 'Delete frame and contents',
  editText: 'Edit text',
  upload: 'Upload pictures',
  uploadTip: 'Upload pictures · or drop them on the canvas',
  generator: 'Draw one directly',
  generatorTip:
    'Draw one directly · as written, on the canvas, not in the chat',
  assets: 'My assets',
  assetsTip: 'My assets · put its pictures on the canvas',
  minimap: 'Minimap',
  exportPng: 'Export PNG',
  exportPngTip: (keys) => `Export PNG (${keys})`,
  exportMore: 'More export formats',
  exportSelection: 'Export selection',
  export: 'Export',
  fileFormat: 'File format',
  exporting: 'Exporting…',
  exportedCanvas: 'Exported the whole canvas',
  exportedSelection: 'Exported the selection',
  exportGoesOn: 'Still exporting; the file downloads when it is done',
  exportEmpty:
    'Nothing to export. Hidden objects, and pictures not finished or failed, are left out.',
  exportFailed: 'Export failed. A picture may not have loaded. Try again.',
  exportLoadFailed:
    'This format did not load. Check the network and try again.',
  exportNoteJpeg: 'Transparent areas are filled with white',
  exportNotePages:
    'One page for each frame; what is outside the frames goes on the last page',
  exportNoteSetLatest: 'Packs the latest set at its delivery sizes',
  exportNoteSetPicked: 'Packs the selected sets at their delivery sizes',
  formatPng: 'PNG',
  formatJpeg: 'JPEG',
  formatSvg: 'SVG',
  formatHtml: 'HTML (web page)',
  formatPdf: 'PDF',
  formatPptx: 'PPTX (page images)',
  formatPptxEditable: 'PPTX (editable text)',
  formatPsd: 'PSD (layers)',
  formatSetZip: 'Set pack (ZIP)',
  kindNames: { ...KIND_NAMES },
  background: 'Background',
  layers: 'Layers',
  undo: 'Undo',
  redo: 'Redo',
  zoom: 'Zoom',
  dropHint: 'Let go to put the pictures on the canvas',
  edit: 'Keep editing',
  cite: 'Add to chat',
  compare: 'Compare',
  compareSource: 'Compare with original',
  download: 'Download',
  copyPrompt: 'Copy description',
  sentPrompt: 'Prompt sent to the image model',
  more: 'More',
  retry: 'Retry',
  delete: 'Delete',
  exportSet: 'Export this set',
  viewSet: 'View this set',
  rename: 'Rename',
  untitled: 'Untitled',
  drawing: 'Drawing now',
  failedNote: 'Not drawn · not charged',
  drawingSize: (size) => `Drawing · ${size}`,
  failedSize: (size) => `Not drawn · ${size}`,
  setCount: (count) => `${count} pictures in this set`,
  selectedCount: (count) => `${count} pictures selected`,
  selectedObjects: (count) => `${count} objects selected`,
  pictureName: (n) => `Picture ${n}`,
  markFirst: 'Click a finished picture, then circle what to change on it',
  thisPicture: 'This picture',
  exitMark: 'Exit circling',
  exitMarkTip: 'Exit circling (Esc)',
  markPickFirst:
    'Click a finished picture first, then circle what to change with the red pen.',
  markEmpty:
    'Draw a circle on the picture to mark what to change. You can circle several places.',
  markEmptyBox:
    'Drag a box on the picture around what to change. You can box several places.',
  markNote: 'How to change this? (optional)',
  markNoteLabel: (n) => `How to change area ${n}`,
  markRemove: 'Remove this one',
  markRemoveLabel: (n) => `Remove area ${n}`,
  clear: 'Clear',
  markDone: 'Done circling',
  markUndo: 'Undo',
  markShape: 'Mark shape',
  markFree: 'Free-hand',
  markBox: 'Box',
  noPrompt: 'This picture has no description',
  promptCopied: 'Description copied',
  copyFailed: 'Copy failed; please copy it by hand',
  pickToCompare: 'Click another picture to compare · Esc to cancel',
  pickReference:
    'Click a picture on the canvas to use as a reference · Esc to cancel',
  deleteSet: 'Delete this set',
  downloadCount: (count) => `Download ${count}`,
  viewThese: 'View these',
  viewLarger: 'View larger',
  markWhat: 'Circle what to change',
  compareWith: 'Compare…',
  seconds: (count) => `${count} s`,
  modelName: (id) => id,
  fitAll: 'Fit all',
  zoom100: 'Zoom to 100%',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fitSelection: 'Fit selection',
  bothReady: 'Both pictures must be finished to compare',
  compareTitle: 'Compare two pictures',
  slide: 'Slide',
  sideBySide: 'Side by side',
  closeTip: 'Close (Esc)',
  closeCompare: 'Close compare',
  slideHint: 'Drag the line in the middle · ← → to nudge · Esc to close',
  escClose: 'Esc to close',
  divider: 'Compare divider',
  compareView: 'Compare view',
  quickEdit: 'Quick edit',
  toolNames: {
    upscale: 'Make sharper',
    removeBg: 'Remove background',
    splitLayers: 'Split into layers',
    expand: 'Expand and change ratio',
    erase: 'Smart erase',
    crop: 'Crop',
    adjust: 'Adjust colors',
    angles: 'Multiple angles',
    vectorize: 'Vectorize',
    editText: 'Change text in picture',
    transform: 'Flip and rotate',
    moveObject: 'Move an element',
    mockup: 'Real-object mockup',
  },
  toolPrompts: {
    upscale:
      'Make this picture sharper; keep the composition, text and subject as they are.',
    removeBg:
      'Remove the background of this picture; keep only the subject, with the details of its edges, on a transparent background.',
    expand:
      'Expand this picture to a new ratio; keep the subject and let the background go on naturally. New ratio:',
    erase:
      'Remove these things from the picture and fill in the background to match what is around them. To remove:',
    angles:
      'Keep the subject’s design, colors and details, and show it from another angle. New angle:',
    moveObject:
      'Move this thing in the picture to a new place; keep the rest as it is and fill in the background where it was. What to move, and where:',
    mockup:
      'Put this design on a real object; keep the details of the pattern, and match the object’s perspective, material and light. The object:',
  },
  editTextTip:
    'Change text in picture · reads the text first (small chat fee), then draws a new picture',
  splitLayersTip:
    'Split into layers · plain background only, done on this device, free',
  promptToolTip: (name) => `${name} · fills the chat box for you to send`,
  quickEditHint: 'Describe how to change it…',
  quickPresets: [
    {
      name: 'Color palette',
      words: ['Warm tones', 'Cool tones', 'Black and white', 'Soft pastels'],
    },
    {
      name: 'Backdrop',
      words: [
        'Plain white background',
        'Indoors in natural light',
        'Outdoor street',
        'Gradient background',
      ],
    },
    {
      name: 'Art style',
      words: ['Watercolor', 'Flat illustration', 'Film photo', 'Line art'],
    },
  ],
  quickJoin: ', ',
  quickRun: 'Generate 1 picture',
  quickRunCost: (cost) => `Generate · ≈${cost}`,
  pictureTextReading: 'Reading the text in the picture…',
  pictureTextNone: 'No text was found in this picture',
  pictureTextLine: (n) => `Text ${n}`,
  pictureTextNote:
    'Drawing a new picture leaves the original as it is; clear a line to remove that text.',
  pictureTextEmpty: 'Leave empty to remove this text',
  pictureTextReadAgain: 'Read again',
  pictureTextApply: 'Draw new picture',
  pictureTextApplyCost: (cost) => `Draw new picture · ≈${cost}`,
  pictureTextTooLong:
    'That is too much text to change at once; change it in a few goes',
  splitting: 'Splitting into layers…',
  splitDone: (count) => `Split into ${count} layers; drag to move them`,
  splitFailed: {
    'too-big': 'The picture is too big to split',
    'not-flat':
      'The background of this picture is not one plain color. You can remove the background first, then split it into layers',
    'no-subject': 'Nothing in this picture can be split off',
    'too-many': 'More than 12 parts; too many to split',
    error: 'Could not split this picture; it is as it was',
  },
  splitStopped: {
    changed:
      'The picture or the selection changed while it was being split; nothing was split',
    readOnly: 'The canvas can only be viewed now; nothing was split',
  },
  layerBackground: 'Background layer',
  layerSubject: (n) => `Subject ${n}`,
  mergeLayers: 'Merge layers',
  mergeTip: 'Merge layers · flatten into one picture, free',
  merging: 'Merging layers…',
  merged: 'Merged into one picture',
  mergeLocked: 'Some of the selection is locked; unlock it to merge',
  mergeFailed: 'Could not merge these; the canvas is as it was',
  moreObjectActions: 'More object actions',
  moreTools: 'More image tools',
  customizeTools: 'Customize toolbar',
  customizeNote:
    'Choose the tools to pin to the toolbar. Drag them in the preview below to reorder.',
  showToolNames: 'Show tool names',
  restoreDefaults: 'Restore defaults',
  cancel: 'Cancel',
  save: 'Save',
  close: 'Close',
  toolbarPreview: 'Toolbar preview',
  reorderHint: 'Drag to reorder, or use the left and right arrow keys',
  unpin: (name) => `Remove ${name}`,
  backToTools: 'Back to picture tools',
  rotation: 'Rotation',
  rotate90: 'Rotate 90°',
  flipX: 'Flip horizontally',
  flipY: 'Flip vertically',
  cropRatio: 'Crop ratio',
  custom: 'Custom',
  cropWidth: 'Crop width',
  cropHeight: 'Crop height',
  cropArea: 'Crop area',
  apply: 'Apply',
  adjustReset: 'Reset',
  adjustAuto: 'Auto',
  adjustGroups: {
    light: 'Lighting',
    color: 'Color',
    detail: 'Fine detail',
    effects: 'Effects',
  },
  adjustSliders: {
    light: 'Brightness',
    exposure: 'Exposure',
    contrast: 'Contrast',
    highlights: 'Highlights',
    shadows: 'Shadows',
    whites: 'Whites',
    blacks: 'Blacks',
    vibrance: 'Vibrance',
    saturation: 'Saturation',
    temperature: 'Color temperature',
    tint: 'Tint',
    sharpness: 'Sharpen',
    clarity: 'Clarity',
    grain: 'Grain',
    vignette: 'Vignette',
    softLight: 'Soft light',
    glow: 'Glow',
  },
  vectorizing: 'Vectorizing…',
  vectorPaths: (n) => `Done. Paths: ${n}`,
  vectorFailed: 'Vectorizing failed. Try another number of colors.',
  colorCount: 'Number of colors',
  downloadSvg: 'Download SVG',
  vectorPreview: 'Vector preview',
  vectorFile: 'vector',
}

/** Labels with the given ones on top; undefined entries keep the old text. */
export function mergeLabels(
  base: CanvasLabels,
  patch?: Partial<CanvasLabels>
): CanvasLabels {
  const out = { ...base }
  if (!patch) return out
  for (const key of Object.keys(patch) as Array<keyof CanvasLabels>) {
    const value = patch[key]
    if (value !== undefined) Object.assign(out, { [key]: value })
  }
  return out
}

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
import type { TFunction } from 'i18next'

import { IMAGE_MODEL_META } from '../../constants'
import type { CanvasLabels } from '../../lib/canvas/labels'

/** The canvas's UI text in the current language. */
export function canvasLabels(t: TFunction): CanvasLabels {
  return {
    canvas: t('Canvas'),
    canvasTools: t('Canvas tools'),
    pictureActions: t('Picture actions'),
    objectActions: t('Selected object tools'),
    select: t('Select'),
    selectTip: t('Select (V)'),
    hand: t('Hand'),
    handTip: t('Hand (H) · or hold Space and drag'),
    mark: t('Circle'),
    markTip: t('Circle (M) · circle what to change on the picture'),
    text: t('Text (T)'),
    rect: t('Rectangle (R)'),
    ellipse: t('Ellipse (O)'),
    line: t('Line (L)'),
    frame: t('Frame (F)'),
    tooMany: t('At most 1,000 objects'),
    group: t('Group objects'),
    ungroup: t('Ungroup'),
    arrange: t('Auto arrange'),
    bringToFront: t('Bring to front'),
    bringForward: t('Bring forward'),
    sendBackward: t('Send backward'),
    sendToBack: t('Send to back'),
    lock: t('Lock'),
    unlock: t('Unlock'),
    duplicate: t('Make a copy'),
    copy: t('Copy'),
    paste: t('Paste'),
    deleteFrame: t('Delete frame'),
    deleteFrameAll: t('Delete frame and contents'),
    editText: t('Edit text'),
    upload: t('Upload pictures'),
    uploadTip: t('Upload pictures · or drop them on the canvas'),
    generator: t('Draw one directly'),
    generatorTip: t(
      'Draw one directly · as written, on the canvas, not in the chat'
    ),
    assets: t('My assets'),
    assetsTip: t('My assets · put its pictures on the canvas'),
    minimap: t('Minimap'),
    exportPng: t('Export PNG'),
    exportPngTip: (keys) => t('Export PNG ({{keys}})', { keys }),
    exportMore: t('More export formats'),
    exportSelection: t('Export selection'),
    export: t('Export'),
    fileFormat: t('File format'),
    exporting: t('Exporting…'),
    exportedCanvas: t('Exported the whole canvas'),
    exportedSelection: t('Exported the selection'),
    exportGoesOn: t('Still exporting; the file downloads when it is done'),
    exportEmpty: t(
      'Nothing to export. Hidden objects, and pictures not finished or failed, are left out.'
    ),
    exportFailed: t('Export failed. A picture may not have loaded. Try again.'),
    exportLoadFailed: t(
      'This format did not load. Check the network and try again.'
    ),
    exportNoteJpeg: t('Transparent areas are filled with white'),
    exportNotePages: t(
      'One page for each frame; what is outside the frames goes on the last page'
    ),
    exportNoteSetLatest: t('Packs the latest set at its delivery sizes'),
    exportNoteSetPicked: t('Packs the selected sets at their delivery sizes'),
    formatPng: t('PNG'),
    formatJpeg: t('JPEG'),
    formatSvg: t('SVG'),
    formatHtml: t('HTML (web page)'),
    formatPdf: t('PDF'),
    formatPptx: t('PPTX (page images)'),
    formatPptxEditable: t('PPTX (editable text)'),
    formatPsd: t('PSD (layers)'),
    formatSetZip: t('Set pack (ZIP)'),
    kindNames: {
      text: t('Text (T)'),
      image: t('Picture'),
      frame: t('Frame (F)'),
      group: t('Group (layer)'),
      rect: t('Rectangle (R)'),
      ellipse: t('Ellipse (O)'),
      line: t('Line (L)'),
    },
    background: t('Canvas background'),
    layers: t('Layers'),
    undo: t('Undo'),
    redo: t('Redo'),
    zoom: t('Zoom'),
    dropHint: t('Let go to put the pictures on the canvas'),
    edit: t('Keep editing'),
    cite: t('Add to chat'),
    compare: t('Compare'),
    compareSource: t('Compare with original'),
    download: t('Download'),
    copyPrompt: t('Copy description'),
    sentPrompt: t('Prompt sent to the image model'),
    more: t('More'),
    retry: t('Retry'),
    delete: t('Delete'),
    exportSet: t('Export this set'),
    viewSet: t('View this set'),
    rename: t('Rename'),
    untitled: t('Untitled'),
    drawing: t('Drawing now'),
    failedNote: t('Not drawn · not charged'),
    drawingSize: (size) => t('Drawing · {{size}}', { size }),
    failedSize: (size) => t('Not drawn · {{size}}', { size }),
    setCount: (count) => t('{{count}} pictures in this set', { count }),
    selectedCount: (count) => t('{{count}} pictures selected', { count }),
    selectedObjects: (count) => t('{{count}} objects selected', { count }),
    pictureName: (n) => t('Picture name {{n}}', { n }),
    markFirst: t('Click a finished picture, then circle what to change on it'),
    thisPicture: t('This picture'),
    exitMark: t('Exit circling'),
    exitMarkTip: t('Exit circling (Esc)'),
    markPickFirst: t(
      'Click a finished picture first, then circle what to change with the red pen.'
    ),
    markEmpty: t(
      'Draw a circle on the picture to mark what to change. You can circle several places.'
    ),
    markEmptyBox: t(
      'Drag a box on the picture around what to change. You can box several places.'
    ),
    markNote: t('How to change this? (optional)'),
    markNoteLabel: (n) => t('How to change area {{n}}', { n }),
    markRemove: t('Remove this one'),
    markRemoveLabel: (n) => t('Remove area {{n}}', { n }),
    clear: t('Clear'),
    markDone: t('Done circling'),
    markUndo: t('Undo'),
    markShape: t('Mark shape'),
    markFree: t('Free-hand'),
    markBox: t('Box'),
    noPrompt: t('This picture has no description'),
    promptCopied: t('Description copied'),
    copyFailed: t('Copy failed; please copy it by hand'),
    pickToCompare: t('Click another picture to compare · Esc to cancel'),
    pickReference: t(
      'Click a picture on the canvas to use as a reference · Esc to cancel'
    ),
    deleteSet: t('Delete this set'),
    downloadCount: (count) => t('Download {{count}}', { count }),
    viewThese: t('View these'),
    viewLarger: t('View larger'),
    markWhat: t('Circle what to change'),
    compareWith: t('Compare…'),
    seconds: (count) => t('{{count}} s', { count }),
    modelName: (id) => IMAGE_MODEL_META[id]?.name ?? id,
    fitAll: t('Fit all'),
    zoom100: t('Zoom to 100%'),
    zoomIn: t('Zoom in'),
    zoomOut: t('Zoom out'),
    fitSelection: t('Fit selection'),
    bothReady: t('Both pictures must be finished to compare'),
    compareTitle: t('Compare two pictures'),
    slide: t('Slide'),
    sideBySide: t('Side by side'),
    closeTip: t('Close (Esc)'),
    closeCompare: t('Close compare'),
    slideHint: t('Drag the line in the middle · ← → to nudge · Esc to close'),
    escClose: t('Esc to close'),
    divider: t('Compare divider'),
    compareView: t('Compare view'),
    quickEdit: t('Quick edit'),
    toolNames: {
      upscale: t('Make sharper'),
      removeBg: t('Remove background'),
      splitLayers: t('Split into layers'),
      expand: t('Expand and change ratio'),
      erase: t('Smart erase'),
      crop: t('Crop'),
      adjust: t('Adjust colors'),
      angles: t('Multiple angles'),
      vectorize: t('Vectorize'),
      editText: t('Change text in picture'),
      transform: t('Flip and rotate'),
      moveObject: t('Move an element'),
      mockup: t('Real-object mockup'),
    },
    toolPrompts: {
      upscale: t(
        'Make this picture sharper; keep the composition, text and subject as they are.'
      ),
      removeBg: t(
        'Remove the background of this picture; keep only the subject, with the details of its edges, on a transparent background.'
      ),
      expand: t(
        'Expand this picture to a new ratio; keep the subject and let the background go on naturally. New ratio:'
      ),
      erase: t(
        'Remove these things from the picture and fill in the background to match what is around them. To remove:'
      ),
      angles: t(
        'Keep the subject’s design, colors and details, and show it from another angle. New angle:'
      ),
      moveObject: t(
        'Move this thing in the picture to a new place; keep the rest as it is and fill in the background where it was. What to move, and where:'
      ),
      mockup: t(
        'Put this design on a real object; keep the details of the pattern, and match the object’s perspective, material and light. The object:'
      ),
    },
    editTextTip: t(
      'Change text in picture · reads the text first (small chat fee), then draws a new picture'
    ),
    splitLayersTip: t(
      'Split into layers · plain background only, done on this device, free'
    ),
    promptToolTip: (name) =>
      t('{{name}} · fills the chat box for you to send', { name }),
    quickEditHint: t('Describe how to change it…'),
    quickPresets: [
      {
        name: t('Color palette'),
        words: [
          t('Warm tones'),
          t('Cool tones'),
          t('Black and white'),
          t('Soft pastels'),
        ],
      },
      {
        name: t('Backdrop'),
        words: [
          t('Plain white background'),
          t('Indoors in natural light'),
          t('Outdoor street'),
          t('Gradient background'),
        ],
      },
      {
        name: t('Art style'),
        words: [
          t('Watercolor'),
          t('Flat illustration'),
          t('Film photo'),
          t('Line art'),
        ],
      },
    ],
    quickJoin: t('，'),
    quickRun: t('Generate 1 picture'),
    quickRunCost: (cost) => t('Generate · ≈{{cost}}', { cost }),
    pictureTextReading: t('Reading the text in the picture…'),
    pictureTextNone: t('No text was found in this picture'),
    pictureTextLine: (n) => t('Text {{n}}', { n }),
    pictureTextNote: t(
      'Drawing a new picture leaves the original as it is; clear a line to remove that text.'
    ),
    pictureTextEmpty: t('Leave empty to remove this text'),
    pictureTextReadAgain: t('Read again'),
    pictureTextApply: t('Draw new picture'),
    pictureTextApplyCost: (cost) => t('Draw new picture · ≈{{cost}}', { cost }),
    pictureTextTooLong: t(
      'That is too much text to change at once; change it in a few goes'
    ),
    splitting: t('Splitting into layers…'),
    splitDone: (count) =>
      t('Split into {{count}} layers; drag to move them', { count }),
    splitFailed: {
      'too-big': t('The picture is too big to split'),
      'not-flat': t(
        'The background of this picture is not one plain color. You can remove the background first, then split it into layers'
      ),
      'no-subject': t('Nothing in this picture can be split off'),
      'too-many': t('More than 12 parts; too many to split'),
      error: t('Could not split this picture; it is as it was'),
    },
    splitStopped: {
      changed: t(
        'The picture or the selection changed while it was being split; nothing was split'
      ),
      readOnly: t('The canvas can only be viewed now; nothing was split'),
    },
    layerBackground: t('Background layer'),
    layerSubject: (n) => t('Subject {{n}}', { n }),
    mergeLayers: t('Merge layers'),
    mergeTip: t('Merge layers · flatten into one picture, free'),
    merging: t('Merging layers…'),
    merged: t('Merged into one picture'),
    mergeLocked: t('Some of the selection is locked; unlock it to merge'),
    mergeFailed: t('Could not merge these; the canvas is as it was'),
    moreObjectActions: t('More object actions'),
    moreTools: t('More image tools'),
    customizeTools: t('Customize toolbar'),
    customizeNote: t(
      'Choose the tools to pin to the toolbar. Drag them in the preview below to reorder.'
    ),
    showToolNames: t('Show tool names'),
    restoreDefaults: t('Restore defaults'),
    cancel: t('Cancel'),
    save: t('Save'),
    close: t('Close'),
    toolbarPreview: t('Toolbar preview'),
    reorderHint: t('Drag to reorder, or use the left and right arrow keys'),
    unpin: (name) => t('Remove {{name}}', { name }),
    backToTools: t('Back to picture tools'),
    rotation: t('Rotation'),
    rotate90: t('Rotate 90°'),
    flipX: t('Flip horizontally'),
    flipY: t('Flip vertically'),
    cropRatio: t('Crop ratio'),
    custom: t('Custom'),
    cropWidth: t('Crop width'),
    cropHeight: t('Crop height'),
    cropArea: t('Crop area'),
    apply: t('Apply'),
    adjustReset: t('Reset'),
    adjustAuto: t('Auto'),
    adjustGroups: {
      light: t('Lighting'),
      color: t('Color'),
      detail: t('Fine detail'),
      effects: t('Effects'),
    },
    adjustSliders: {
      light: t('Brightness'),
      exposure: t('Exposure'),
      contrast: t('Contrast'),
      highlights: t('Highlights'),
      shadows: t('Shadows'),
      whites: t('Whites'),
      blacks: t('Blacks'),
      vibrance: t('Vibrance'),
      saturation: t('Saturation'),
      temperature: t('Color temperature'),
      tint: t('Tint'),
      sharpness: t('Sharpen'),
      clarity: t('Clarity'),
      grain: t('Grain'),
      vignette: t('Vignette'),
      softLight: t('Soft light'),
      glow: t('Glow'),
    },
    vectorizing: t('Vectorizing…'),
    vectorPaths: (n) => t('Done. Paths: {{n}}', { n }),
    vectorFailed: t('Vectorizing failed. Try another number of colors.'),
    colorCount: t('Number of colors'),
    downloadSvg: t('Download SVG'),
    vectorPreview: t('Vector preview'),
    vectorFile: t('vector'),
  }
}

export const BASE_CORNER_SIZE = 40
export const MIN_CARD_DIMENSION = 80

const round = value => Math.round(value * 100) / 100

/**
 * Computes non-distorting 9-slice geometry parameters for the given box size.
 * Corners stay square at `cornerSize` while only straight rails stretch.
 */
export function nineSliceGeometry(width, height, { cornerSize = BASE_CORNER_SIZE, thickness = 1 } = {}) {
  const safeW = Math.max(0, Number(width) || 0)
  const safeH = Math.max(0, Number(height) || 0)
  const corner = Math.max(0, Math.min(cornerSize, safeW / 2, safeH / 2))
  const scale = cornerSize > 0 ? corner / cornerSize : 1
  return {
    width: round(safeW),
    height: round(safeH),
    corner: round(corner),
    railX: round(Math.max(0, safeW - 2 * corner)),
    railY: round(Math.max(0, safeH - 2 * corner)),
    scale: round(scale || 1),
    strokeWidth: round(scale > 0 ? thickness / scale : thickness),
  }
}

/**
 * Generates a closed SVG path with non-distorting scalloped corners for `width × height`.
 * Use `inset: 0` for CSS `clip-path: path(...)` and `inset: thickness / 2` for crisp SVG strokes.
 */
export function nineSliceOutlinePath(width, height, { cornerSize = BASE_CORNER_SIZE, inset = 0 } = {}) {
  const w = Number(width) || 0
  const h = Number(height) || 0
  if (w <= inset * 2 || h <= inset * 2) return ''

  const x0 = inset
  const y0 = inset
  const x1 = w - inset
  const y1 = h - inset
  const c = Math.max(0, Math.min(cornerSize, (x1 - x0) / 2, (y1 - y0) / 2))
  const f = v => round(v)

  if (c < 2) {
    return `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y0)}L${f(x1)} ${f(y1)}L${f(x0)} ${f(y1)}Z`
  }

  const p = [
    `M${f(x0 + c)} ${f(y0)}`,
    `L${f(x1 - c)} ${f(y0)}`,
    // Top-right scalloped corner
    `C${f(x1 - 0.76 * c)} ${f(y0)},${f(x1 - 0.58 * c)} ${f(y0 + 0.02 * c)},${f(x1 - 0.46 * c)} ${f(y0 + 0.08 * c)}`,
    `C${f(x1 - 0.38 * c)} ${f(y0 + 0.22 * c)},${f(x1 - 0.22 * c)} ${f(y0 + 0.38 * c)},${f(x1 - 0.08 * c)} ${f(y0 + 0.46 * c)}`,
    `C${f(x1 - 0.02 * c)} ${f(y0 + 0.58 * c)},${f(x1)} ${f(y0 + 0.76 * c)},${f(x1)} ${f(y0 + c)}`,
    `L${f(x1)} ${f(y1 - c)}`,
    // Bottom-right scalloped corner
    `C${f(x1)} ${f(y1 - 0.76 * c)},${f(x1 - 0.02 * c)} ${f(y1 - 0.58 * c)},${f(x1 - 0.08 * c)} ${f(y1 - 0.46 * c)}`,
    `C${f(x1 - 0.22 * c)} ${f(y1 - 0.38 * c)},${f(x1 - 0.38 * c)} ${f(y1 - 0.22 * c)},${f(x1 - 0.46 * c)} ${f(y1 - 0.08 * c)}`,
    `C${f(x1 - 0.58 * c)} ${f(y1 - 0.02 * c)},${f(x1 - 0.76 * c)} ${f(y1)},${f(x1 - c)} ${f(y1)}`,
    `L${f(x0 + c)} ${f(y1)}`,
    // Bottom-left scalloped corner
    `C${f(x0 + 0.76 * c)} ${f(y1)},${f(x0 + 0.58 * c)} ${f(y1 - 0.02 * c)},${f(x0 + 0.46 * c)} ${f(y1 - 0.08 * c)}`,
    `C${f(x0 + 0.38 * c)} ${f(y1 - 0.22 * c)},${f(x0 + 0.22 * c)} ${f(y1 - 0.38 * c)},${f(x0 + 0.08 * c)} ${f(y1 - 0.46 * c)}`,
    `C${f(x0 + 0.02 * c)} ${f(y1 - 0.58 * c)},${f(x0)} ${f(y1 - 0.76 * c)},${f(x0)} ${f(y1 - c)}`,
    `L${f(x0)} ${f(y0 + c)}`,
    // Top-left scalloped corner
    `C${f(x0)} ${f(y0 + 0.76 * c)},${f(x0 + 0.02 * c)} ${f(y0 + 0.58 * c)},${f(x0 + 0.08 * c)} ${f(y0 + 0.46 * c)}`,
    `C${f(x0 + 0.22 * c)} ${f(y0 + 0.38 * c)},${f(x0 + 0.38 * c)} ${f(y0 + 0.22 * c)},${f(x0 + 0.46 * c)} ${f(y0 + 0.08 * c)}`,
    `C${f(x0 + 0.58 * c)} ${f(y0 + 0.02 * c)},${f(x0 + 0.76 * c)} ${f(y0)},${f(x0 + c)} ${f(y0)}`,
    'Z',
  ]
  return p.join('')
}

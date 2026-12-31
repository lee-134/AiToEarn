export interface ParsedImageSize {
  width: number
  height: number
}

export function parseImageSize(size: string): ParsedImageSize | null {
  const matched = /^(\d+)x(\d+)$/.exec(size.trim())
  if (!matched) {
    return null
  }

  const width = Number(matched[1])
  const height = Number(matched[2])
  if (width <= 0 || height <= 0) {
    return null
  }

  return { width, height }
}

/**
 * 将期望尺寸对齐到上游实际支持的尺寸列表，优先保证宽高比接近，其次保证像素量接近。
 */
export function pickSupportedImageSize(size: string, supportedSizes: string[]): string {
  if (supportedSizes.length === 0 || supportedSizes.includes(size)) {
    return size
  }

  const target = parseImageSize(size)
  if (!target) {
    return size
  }

  const targetRatio = target.width / target.height
  const targetArea = target.width * target.height

  let picked: string | undefined
  let pickedRatioDelta = Number.POSITIVE_INFINITY
  let pickedAreaDelta = Number.POSITIVE_INFINITY

  for (const candidate of supportedSizes) {
    const parsed = parseImageSize(candidate)
    if (!parsed) {
      continue
    }

    const ratioDelta = Math.abs(parsed.width / parsed.height - targetRatio)
    const areaDelta = Math.abs(parsed.width * parsed.height - targetArea)
    if (ratioDelta < pickedRatioDelta || (ratioDelta === pickedRatioDelta && areaDelta < pickedAreaDelta)) {
      picked = candidate
      pickedRatioDelta = ratioDelta
      pickedAreaDelta = areaDelta
    }
  }

  return picked ?? size
}

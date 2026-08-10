type PhotoKind = 'marker' | 'album'

const PHOTO_SPECS: Record<PhotoKind, { maxBytes: number; maxLongEdge: number }> = {
  marker: { maxBytes: 5 * 1024 * 1024, maxLongEdge: 1600 },
  album: { maxBytes: 15 * 1024 * 1024, maxLongEdge: 2400 },
}

const SUPPORTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_SOURCE_BYTES = 50 * 1024 * 1024
const QUALITY_STEPS = [0.88, 0.78, 0.68, 0.58]
const SIZE_STEPS = [1, 0.85, 0.7]

export function scaledPhotoDimensions(width: number, height: number, maxLongEdge: number, sizeStep = 1) {
  const scale = Math.min(1, maxLongEdge / Math.max(width, height)) * sizeStep
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function decodePhoto(file: File): Promise<{ image: HTMLImageElement; url: string }> {
  const url = URL.createObjectURL(file)
  const image = new Image()
  return new Promise((resolve, reject) => {
    image.onload = () => resolve({ image, url })
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('写真を読み取れませんでした。JPEG、PNG、WebPを選択してください。'))
    }
    image.src = url
  })
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('写真を送信用に変換できませんでした。'))
    }, 'image/jpeg', quality)
  })
}

export async function preparePhoto(file: File, kind: PhotoKind): Promise<File> {
  if (!SUPPORTED_TYPES.has(file.type)) throw new Error('JPEG、PNG、WebPのみ利用できます。')
  if (file.size <= 0) throw new Error('空の写真ファイルは利用できません。')
  if (file.size > MAX_SOURCE_BYTES) throw new Error('元の写真は50MB以下にしてください。')

  const spec = PHOTO_SPECS[kind]
  const { image, url } = await decodePhoto(file)
  try {
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('写真のサイズを確認できませんでした。')
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('写真を送信用に変換できませんでした。')

    for (const sizeStep of SIZE_STEPS) {
      const size = scaledPhotoDimensions(image.naturalWidth, image.naturalHeight, spec.maxLongEdge, sizeStep)
      canvas.width = size.width
      canvas.height = size.height
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, size.width, size.height)
      context.drawImage(image, 0, 0, size.width, size.height)

      for (const quality of QUALITY_STEPS) {
        const blob = await canvasToJpeg(canvas, quality)
        if (blob.size <= spec.maxBytes) {
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo'
          return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified })
        }
      }
    }
  } finally {
    URL.revokeObjectURL(url)
  }

  throw new Error(`写真を${kind === 'marker' ? '5' : '15'}MB以下へ変換できませんでした。別の写真を選択してください。`)
}

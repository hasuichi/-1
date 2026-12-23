import JSZip from 'jszip'
import type { Storyboard } from '../types'

function dataUriToBlob(uri: string): Blob {
  const comma = uri.indexOf(',')
  const header = uri.slice(0, comma)
  const body = uri.slice(comma + 1)
  const mimeMatch = header.match(/^data:([^;]+)/i)
  const mime = mimeMatch ? mimeMatch[1] : 'image/png'

  if (/;base64/i.test(header)) {
    const binary = atob(body)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return new Blob([bytes], { type: mime })
  }

  const text = decodeURIComponent(body)
  return new Blob([new TextEncoder().encode(text)], { type: mime })
}

function extFromMime(mime: string): string {
  if (mime.includes('svg')) return 'svg'
  if (mime.includes('png')) return 'png'
  const sub = mime.split('/')[1] || 'png'
  const cleaned = sub.replace(/[^a-z0-9]/gi, '').toLowerCase()
  return cleaned || 'png'
}

function safeName(text: string): string {
  return text.replace(/[\\/:*?"<>|]/g, '_')
}

export async function downloadImages(sb: Storyboard): Promise<number> {
  const zip = new JSZip()
  let count = 0

  for (const shot of sb.shots) {
    const url = shot.imageUrl?.trim()
    if (!url) continue

    try {
      let blob: Blob
      let mime: string
      if (url.startsWith('data:')) {
        blob = dataUriToBlob(url)
        mime = blob.type
      } else {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        blob = await res.blob()
        mime = blob.type || 'image/png'
      }
      const ext = extFromMime(mime)
      zip.file(`镜${shot.no}.${ext}`, blob)
      count++
    } catch {
      // 跳过无法读取的单个画面，继续打包其余镜头
    }
  }

  if (count === 0) return 0

  const zipBlob = await zip.generateAsync({ type: 'blob' })
  const zipUrl = URL.createObjectURL(zipBlob)
  const themePrefix = safeName(Array.from(sb.meta.theme || '分镜').slice(0, 20).join(''))
  const filename = `分镜-${themePrefix}-${Date.now()}.zip`
  const a = document.createElement('a')
  a.href = zipUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(zipUrl), 1000)

  return count
}

import type { AspectRatio } from '../types'
import { RATIO_SIZE } from './prompt'

export interface MockImageParams {
  no: string
  theme: string
  prompt: string
  aspectRatio: AspectRatio
  seed?: number
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&apos;')
    .replace(/"/g, '&quot;')
}

function truncate(text: string, max: number): string {
  const chars = Array.from(text)
  return chars.length > max ? chars.slice(0, max).join('') + '…' : text
}

export function makePlaceholderSvg({
  no,
  theme,
  prompt,
  aspectRatio,
}: MockImageParams): string {
  const { width: w, height: h } = RATIO_SIZE[aspectRatio]
  const hue = (Number(no) * 47) % 360
  const hue2 = (hue + 60) % 360
  const titleSize = Math.round(w * 0.058)
  const themeSize = Math.round(w * 0.034)
  const promptSize = Math.round(w * 0.017)
  const footSize = Math.round(w * 0.013)
  const pad = Math.round(w * 0.06)
  const themeText = escapeXml(truncate(theme, 14))
  const promptText = escapeXml(truncate(prompt, 44))
  const noText = escapeXml(`镜 ${no}`)

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${hue}, 62%, 24%)"/>
      <stop offset="100%" stop-color="hsl(${hue2}, 58%, 12%)"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="60%">
      <stop offset="0%" stop-color="hsl(${hue}, 85%, 60%)" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="hsl(${hue}, 85%, 60%)" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <rect width="${w}" height="${h}" fill="url(#glow)"/>
  <rect x="${pad}" y="${Math.round(h * 0.32)}" width="${Math.round(w * 0.12)}" height="${Math.round(titleSize * 0.1)}" rx="4" fill="hsl(${hue}, 90%, 72%)"/>
  <text x="${pad}" y="${Math.round(h * 0.42)}" fill="#ffffff" font-size="${titleSize}" font-weight="700" font-family="sans-serif">${noText}</text>
  <text x="${pad}" y="${Math.round(h * 0.50)}" fill="hsl(${hue2}, 90%, 84%)" font-size="${themeSize}" font-weight="600" font-family="sans-serif">${themeText}</text>
  <text x="${pad}" y="${Math.round(h * 0.57)}" fill="#d6dceb" font-size="${promptSize}" font-family="sans-serif">${promptText}</text>
  <line x1="${pad}" y1="${Math.round(h * 0.88)}" x2="${w - pad}" y2="${Math.round(h * 0.88)}" stroke="#ffffff" stroke-opacity="0.15" stroke-width="1"/>
  <text x="${pad}" y="${Math.round(h * 0.92)}" fill="#9aa4b8" font-size="${footSize}" font-family="sans-serif">占位图 · 配置 API Key 后生成真实画面</text>
</svg>`

  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

export const MIN_SHOT_DURATION = 2

// 艺术化时长分配：按镜头节奏权重分配，保证每镜 ≥ MIN_SHOT_DURATION，总和严格等于 total
export function distributeDuration(total: number, count: number, min = MIN_SHOT_DURATION): number[] {
  if (count <= 0 || total < min) return []
  const maxCount = Math.max(1, Math.floor(total / min))
  const n = Math.min(count, maxCount)
  if (n === 1) return [total]

  const weights = Array.from({ length: n }, (_, i) => {
    const wave = 0.72 + 0.56 * Math.abs(Math.sin((i + 1) * 1.37))
    const opening = i === 0 ? 1.22 : 1
    const ending = i === n - 1 ? 1.3 : 1
    const climax = i === Math.floor(n * 0.65) ? 0.68 : 1
    return wave * opening * ending * climax
  })

  const base = Array.from({ length: n }, () => min)
  const remain = Math.max(0, total - n * min)
  const sumW = weights.reduce((a, b) => a + b, 0)
  const raw = weights.map(w => (remain * w) / sumW)
  const floors = raw.map(Math.floor)
  let left = remain - floors.reduce((a, b) => a + b, 0)

  const order = raw
    .map((v, i) => ({ i, frac: v - floors[i] }))
    .sort((a, b) => b.frac - a.frac)

  for (let k = 0; k < order.length && left > 0; k++) {
    floors[order[k].i]++
    left--
  }

  return base.map((b, i) => b + floors[i])
}

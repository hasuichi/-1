import type { Shot } from '../types'
import { MIN_SHOT_DURATION } from './durationDistribute'

export function alignDurations(shots: Shot[], total: number, min = MIN_SHOT_DURATION): Shot[] {
  if (!shots.length) return shots

  const maxCount = Math.max(1, Math.floor(total / min))
  const kept = shots.length > maxCount ? shots.slice(0, maxCount).map(s => ({ ...s })) : shots.map(s => ({ ...s }))

  const sum = kept.reduce((a, b) => a + b.duration, 0)
  if (sum === total && kept.every(s => s.duration >= min)) return kept

  const n = kept.length
  const base = n * min
  if (total < base) {
    kept[0].duration = total
    return kept
  }
  const extra = total - base
  const weights = kept.map(s => Math.max(0.2, s.duration - min + 1))
  const sumW = weights.reduce((a, b) => a + b, 0)
  const raw = weights.map(w => (extra * w) / sumW)
  const floors = raw.map(Math.floor)
  let left = extra - floors.reduce((a, b) => a + b, 0)
  const order = raw
    .map((v, i) => ({ i, frac: v - floors[i] }))
    .sort((a, b) => b.frac - a.frac)
  for (let k = 0; k < order.length && left > 0; k++) {
    floors[order[k].i]++
    left--
  }
  kept.forEach((s, i) => {
    s.duration = min + floors[i]
  })
  return kept
}

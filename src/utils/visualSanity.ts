import type { ShotSize } from '../types'
import { PERSON_TRACE_PATTERN } from './cinematography'
import { isFixedObject, isLiquidOrSoftSurface } from './wordClass'

// 画面描述合理性自检：纠正景别粒度错配、固定物被移动、液体材质错配、人物痕迹泄漏、抽象拟人及重复分句
const MICRO_DETAIL = /指节|指尖|手指|颗粒|纤毫|刻痕|接缝|磨损痕迹|表面纹理|纹理与边缘|边角与磨损|表面纹路|压痕|水珠|衣褶|发丝|扣件/
const CLOSE_ACTION = /俯身查看|扣住|握紧|指节|手指|紧贴身前|停在\{|停在石阶旁/
const MACRO_FRAME = /地平线|铺满整个画幅|完整展开|整体空间完整入画|空间关系完整可见|完整范围一览无余|极小的人形|约占五分之一|从头到脚|俯瞰/
const SOLID_MATERIAL = /压痕|擦痕|漆皮|接缝|刻痕|磨损/
const ABSTRACT_CLAUSE = /元素向主体聚拢|向画面中心聚拢|冲突抵达|冲突落定|叙事|情绪|氛围|节奏|张力/
const NEGATIVE_PATTERN = /没有出现|不再出现|未见|不可见|并未/

export interface VisualSanityOptions {
  shotSize: ShotSize
  focus: string
  supporting: string
  hasCharacter: boolean
}

function bigrams(text: string): Set<string> {
  const clean = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')
  const set = new Set<string>()
  for (let i = 0; i < clean.length - 1; i++) set.add(clean.slice(i, i + 2))
  return set
}

function similar(a: string, b: string): boolean {
  const ga = bigrams(a)
  const gb = bigrams(b)
  if (!ga.size || !gb.size) return false
  let shared = 0
  for (const g of ga) if (gb.has(g)) shared++
  return shared / Math.min(ga.size, gb.size) >= 0.62
}

export function visualSignature(text: string): Set<string> {
  return bigrams(text)
}

export function visualSimilarity(a: string, b: string): number {
  const ga = bigrams(a)
  const gb = bigrams(b)
  if (!ga.size || !gb.size) return 0
  let shared = 0
  for (const g of ga) if (gb.has(g)) shared++
  return shared / Math.min(ga.size, gb.size)
}

function fallbackForSize(opts: VisualSanityOptions): string {
  const { shotSize, focus, supporting } = opts
  if (shotSize === '大远景' || shotSize === '远景') {
    return `${focus}与${supporting}在远处位置清楚，前后层次分明`
  }
  if (shotSize === '全景' || shotSize === '中全景') {
    return `${focus}与${supporting}完整入画，在画面中的相对位置清楚`
  }
  if (shotSize === '特写' || shotSize === '大特写') {
    return `${focus}与${supporting}相接的局部占据画框，边缘与表面细节分明`
  }
  return `${focus}与${supporting}在画面中位置明确，边缘轮廓清晰`
}

export function sanitizeVisualDescription(description: string, opts: VisualSanityOptions): string {
  const wide = opts.shotSize === '大远景' || opts.shotSize === '远景' || opts.shotSize === '全景'
  const far = opts.shotSize === '大远景' || opts.shotSize === '远景'
  const close = opts.shotSize === '特写' || opts.shotSize === '大特写'
  const medium = opts.shotSize === '中景' || opts.shotSize === '中近景' || opts.shotSize === '近景'
  const fixedFocus = isFixedObject(opts.focus)
  const fixedSupport = isFixedObject(opts.supporting)
  const liquidFocus = isLiquidOrSoftSurface(opts.focus)
  const clauses = description.split('；').map(s => s.trim()).filter(Boolean)
  const out: string[] = []

  for (const raw of clauses) {
    let c = raw.replace(/\s+/g, ' ')
    // 只写镜框里实际出现的正面内容，禁止「没有出现…」这类否定式描述
    if (NEGATIVE_PATTERN.test(c)) {
      c = c.replace(/，?(?:没有出现|不再出现|未见|不可见|并未)[^，；。]*/g, '').replace(/^，|，$/g, '')
      if (!c) continue
    }
    if (!opts.hasCharacter && PERSON_TRACE_PATTERN.test(c)) continue
    if (ABSTRACT_CLAUSE.test(c)) continue

    // 景别与内容粒度严格一致：远景不写局部细节，近景不写宏大取景，特写不写全身/地平线
    if (far && (MICRO_DETAIL.test(c) || CLOSE_ACTION.test(c))) {
      c = `${opts.focus}与${opts.supporting}在远处轮廓清楚，前后位置关系分明`
    } else if (wide && MICRO_DETAIL.test(c)) {
      c = `${opts.focus}与${opts.supporting}的轮廓和前后层次清晰可辨`
    }
    if (close && MACRO_FRAME.test(c)) continue
    if (medium && /地平线|铺满整个画幅|俯瞰|极小的人形|约占五分之一/.test(c)) continue
    if (close && !opts.hasCharacter && /衣摆|发丝|站姿/.test(c)) continue
    if (opts.hasCharacter && (far || wide) && /指节|手指扣住|指尖与/.test(c)) continue

    if (fixedFocus || fixedSupport) {
      const fixed = fixedFocus ? opts.focus : opts.supporting
      const escaped = fixed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      // 仅当固定物作为动作主语出现时纠正，避免误伤「将雨伞放回长椅旁」这类固定物作地点的合理句
      const actingOnFixed = new RegExp(
        `^${escaped}[^，；]{0,12}(?:倾倒|滑向|移位|移开|放回|挪开|推至|扣住|握住|拿起|扶住|摆弄|移动|安置|紧紧相接|挪至|移至)`
      )
      if (actingOnFixed.test(c)) {
        c = `${fixed}保持原位，边缘与相邻物件的间距清晰可辨`
      }
    }
    if (liquidFocus && SOLID_MATERIAL.test(c)) {
      c = `${opts.focus}表面泛起细密涟漪，映出的轮廓随水面轻微晃动`
    }
    if (c && !out.some(prev => prev === c || similar(prev, c))) out.push(c)
  }
  if (!out.length) return fallbackForSize(opts)
  return out.join('；').replace(/；；+/g, '；').replace(/，。/g, '。').trim()
}

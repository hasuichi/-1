import type { GenerateParams, GenerationProgress } from '../types'
import type { ThemeAnalysis } from './cinematography'
import type { VideoCategoryProfile } from './videoCategories'
import { resultsToContext, searchWebMultiSource, type SearchResult } from './search'
import { extractNounPhrases, isConcreteNoun } from './wordClass'
import { classifyKeywordAngle, isThemeRelatedSuggestion } from './suggestions'

export interface ResearchBundle {
  context: string
  nouns: string[]
  usageNotes?: string[]
}

export interface KeywordResearch {
  context: string
  usageNotes: string[]
  checked: string[]
  offlineFallback?: boolean
}

async function runQueries(
  queries: string[],
  label: string,
  percentBase: number,
  onProgress?: (p: GenerationProgress) => void
): Promise<SearchResult[]> {
  const picked = Array.from(new Set(queries.filter(Boolean))).slice(0, 4)
  const collected: SearchResult[] = []
  for (let i = 0; i < picked.length; i++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    onProgress?.({ stage: label, percent: percentBase + Math.round(((i + 1) / picked.length) * 8), detail: picked[i] })
    try {
      const list = await searchWebMultiSource(picked[i], controller.signal)
      collected.push(...list.slice(0, 4))
    } catch {
      // 单条检索失败不影响其他检索词
    } finally {
      clearTimeout(timer)
    }
  }
  return collected
}

function extractResearchNouns(results: SearchResult[], analysis: ThemeAnalysis, limit: number): string[] {
  const out: string[] = []
  for (const r of results) {
    const nouns = extractNounPhrases(`${r.title} ${r.snippet}`)
    for (const noun of nouns) {
      if (!isConcreteNoun(noun)) continue
      if (!isThemeRelatedSuggestion(noun, analysis.subject, analysis.coreObject, analysis.coreAction, analysis.specificContent)) continue
      if (!out.includes(noun)) out.push(noun)
      if (out.length >= limit) return out
    }
  }
  return out
}

// 剧本阶段联网：检索主题与具体内容的具象资料，为剧本提供真实可入画的事物与参考
export async function researchForScript(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  onProgress?: (p: GenerationProgress) => void
): Promise<ResearchBundle> {
  if (params.autoSearch === false) return { context: '', nouns: [] }
  const queries = [
    analysis.coreObject,
    ...extractNounPhrases(`${params.theme} ${params.specificContent || ''}`).slice(0, 3),
    category.searchTerms[0],
  ]
  const results = await runQueries(queries, '正在联网检索剧本参考资料', 8, onProgress)
  return {
    context: resultsToContext(results.slice(0, 3)).slice(0, 240),
    nouns: extractResearchNouns(results, analysis, 8),
  }
}

// 已选关键词强制联网核验：在剧本生成完成前逐个检索词义与常见搭配，
// 并给出精确词性/叙事用法，确保每个关键词以正确形式进入剧本与分镜
export async function researchSelectedKeywords(
  selected: string[],
  onProgress?: (p: GenerationProgress) => void
): Promise<KeywordResearch> {
  const terms = Array.from(new Set(selected.map(s => s.trim()).filter(Boolean))).slice(0, 20)
  if (!terms.length) return { context: '', usageNotes: [], checked: [] }
  const queries = terms.flatMap(term => [`${term} 是什么意思 用法`, `${term} 常见搭配 场景`]).slice(0, 20)
  const collected: SearchResult[] = []
  let succeeded = 0
  for (let i = 0; i < queries.length; i += 4) {
    const batch = queries.slice(i, i + 4)
    const settled = await Promise.allSettled(batch.map(q => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 5000)
      return searchWebMultiSource(q, controller.signal).finally(() => clearTimeout(timer))
    }))
    settled.forEach(item => {
      if (item.status === 'fulfilled' && item.value.length) {
        succeeded++
        collected.push(...item.value.slice(0, 3))
      }
    })
    onProgress?.({
      stage: '正在联网核验已选关键词的用法',
      percent: 12 + Math.round(((i + batch.length) / queries.length) * 8),
      detail: batch[0],
    })
  }
  // 联网不可达时不阻断生成：仍以本地词性规则给出正确用法，由上层提示已降级
  const offlineFallback = !succeeded

  const usageNotes = terms.map(term => {
    const angle = classifyKeywordAngle(term)
    const form: Record<string, string> = {
      object: '具象物件，作可见动作的承受者或陪衬',
      action: '动作词，化为该镜真实发生的可见行为',
      mood: '情绪/气质词，化为间距、留白、停驻与材质细节',
      relation: '关系词，化为前后镜距离与状态对照',
      scene: '场景/空间词，化为可见的空间位置与前后层次',
      concept: '概念/议题/作品/人物词，化为书页字样、旧海报、笔记、陈列或感官物证，不得当物件摆放或喊口号',
    }
    return `「${term}」=${form[angle]}`
  })
  // 联网释义只取短标题，作为词义与搭配的真实参考，不引入与主题无关的新物件
  const hints = Array.from(new Set(collected.map(r => r.title.trim()).filter(t => t.length >= 3 && t.length <= 24))).slice(0, 6)
  const context = hints.length ? `关键词联网词义参考：${hints.join('；')}` : ''
  return { context, usageNotes, checked: terms, offlineFallback }
}

// 分镜阶段联网：检索分类构图与画面细节资料，修正画面描述用词与具体效果
export async function researchForStoryboard(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  onProgress?: (p: GenerationProgress) => void
): Promise<ResearchBundle> {
  if (params.autoSearch === false) return { context: '', nouns: [] }
  const queries = [
    ...category.searchTerms.slice(0, 2),
    analysis.coreObject,
    ...extractNounPhrases(params.specificContent || '').slice(0, 1),
  ]
  const results = await runQueries(queries, '正在联网检索画面与构图参考', 42, onProgress)
  return {
    context: resultsToContext(results.slice(0, 3)).slice(0, 240),
    nouns: extractResearchNouns(results, analysis, 8),
  }
}

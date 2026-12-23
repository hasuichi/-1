import type { GenerateParams, GenerationProgress } from '../types'
import type { ThemeAnalysis } from './cinematography'
import type { VideoCategoryProfile } from './videoCategories'
import { resultsToContext, searchWebMultiSource, type SearchResult } from './search'
import { extractNounPhrases, isConcreteNoun } from './wordClass'
import { isThemeRelatedSuggestion } from './suggestions'

export interface ResearchBundle {
  context: string
  nouns: string[]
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

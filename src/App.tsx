import { useCallback, useEffect, useState } from 'react'
import type { CameraMove, GenerateParams, Shot, Storyboard, VideoCategory, VisualStyle } from './types'
import { CAMERA_MOVE_LIST } from './utils/cinematography'
import { VISUAL_STYLES } from './utils/styleProfiles'
import { VIDEO_CATEGORIES } from './utils/videoCategories'
import InputPage from './pages/InputPage'
import StoryboardPage from './pages/StoryboardPage'
import ToastProvider, { useToast } from './components/Toast'

const LEGACY_MOVE_MAP: Record<string, CameraMove> = {
  推: '缓推', 拉: '缓拉', 摇: '横摇', 移: '横移', 跟: '后跟', 固定: '固定机位',
}

// 旧版视觉风格已迁移到视频分类，恢复旧数据时自动映射
const LEGACY_STYLE_TO_CATEGORY: Record<string, VideoCategory> = {
  电影感: '电影',
  商业广告: '广告',
  纪录片: '纪录片',
}

function normalizeMove(move?: string): CameraMove {
  if (!move) return '固定机位'
  if ((CAMERA_MOVE_LIST as string[]).includes(move)) return move as CameraMove
  return LEGACY_MOVE_MAP[move] || '固定机位'
}

function normalizeStyleAndCategory(
  rawStyle?: string,
  rawCategory?: string
): { style: VisualStyle; videoCategory: VideoCategory } {
  const category: VideoCategory =
    rawCategory && (VIDEO_CATEGORIES as string[]).includes(rawCategory)
      ? (rawCategory as VideoCategory)
      : LEGACY_STYLE_TO_CATEGORY[rawStyle || ''] || '电影'
  const style: VisualStyle =
    rawStyle && (VISUAL_STYLES as string[]).includes(rawStyle)
      ? (rawStyle as VisualStyle)
      : '写实'
  return { style, videoCategory: category }
}

const STORAGE_KEY = 'ai-storyboard:data'

function normalizeShot(s: Partial<Shot>, i: number): Shot {
  return {
    id: s.id || `shot-restored-${i}`,
    no: s.no || String(i + 1).padStart(2, '0'),
    duration: Math.max(2, Number(s.duration) || 2),
    brief: s.brief || '',
    shotSize: s.shotSize || '全景',
    cameraMove: normalizeMove(s.cameraMove),
    description: s.description || '',
    lighting: s.lighting || '自然光',
    audio: s.audio || '',
    dialogue: s.dialogue || '',
    editingTip: s.editingTip || '',
    prompt: s.prompt || '',
    promptSuggestion: s.promptSuggestion || '',
    imageUrl: s.imageUrl || '',
    imageStatus: s.imageStatus === 'loading' || s.imageStatus === 'error' ? 'idle' : s.imageStatus || 'idle',
    imageError: '',
  }
}

export function normalizeStoryboard(raw: Partial<Storyboard>): Storyboard | null {
  if (!raw || !Array.isArray(raw.shots) || !raw.shots.length || !raw.meta) return null
  const { style, videoCategory } = normalizeStyleAndCategory(raw.meta.style, raw.meta.videoCategory)
  return {
    meta: {
      theme: raw.meta.theme || '',
      specificContent: raw.meta.specificContent || '',
      duration: raw.meta.duration || 0,
      aspectRatio: raw.meta.aspectRatio || '16:9',
      videoCategory,
      hasCharacter: raw.meta.hasCharacter ?? true,
      selectedSuggestions: Array.isArray(raw.meta.selectedSuggestions) ? raw.meta.selectedSuggestions : [],
      enrichSuggestions: raw.meta.enrichSuggestions ?? false,
      style,
      customStyle: raw.meta.customStyle || '',
      mood: raw.meta.mood || '',
      shotCountMode: raw.meta.shotCountMode || 'auto',
      fixedCount: raw.meta.fixedCount || 8,
      randomMin: raw.meta.randomMin || 8,
      randomMax: raw.meta.randomMax || 30,
      searchContext: raw.meta.searchContext || '',
      autoSearch: raw.meta.autoSearch ?? true,
      defaultNarration: raw.meta.defaultNarration ?? true,
      qualityTier: raw.meta.qualityTier || 'standard',
      qualityMinutes: raw.meta.qualityMinutes || 3,
    },
    globalVisual: raw.globalVisual || {
      character: '',
      scene: '',
      colorTone: '',
      lighting: '',
      styleKeywords: [],
      negativePrompt: '',
      seed: 100000,
    },
    shots: raw.shots.map(normalizeShot),
    createdAt: raw.createdAt || new Date().toISOString(),
  }
}

// 从已保存的脚本元数据还原生成参数，保证刷新后重新生成仍沿用原设置
function paramsFromMeta(m: Storyboard['meta']): GenerateParams {
  return {
    theme: m.theme,
    specificContent: m.specificContent,
    duration: m.duration,
    aspectRatio: m.aspectRatio,
    videoCategory: m.videoCategory,
    hasCharacter: m.hasCharacter,
    selectedSuggestions: m.selectedSuggestions,
    enrichSuggestions: m.enrichSuggestions,
    style: m.style,
    customStyle: m.customStyle,
    mood: m.mood,
    shotCountMode: m.shotCountMode,
    fixedCount: m.fixedCount,
    randomMin: m.randomMin,
    randomMax: m.randomMax,
    searchContext: m.searchContext,
    autoSearch: m.autoSearch,
    defaultNarration: m.defaultNarration,
    qualityTier: m.qualityTier,
    qualityMinutes: m.qualityMinutes,
  }
}

function sanitizeForStorage(sb: Storyboard): Storyboard {
  return {
    ...sb,
    shots: sb.shots.map(s => {
      if (s.imageUrl.startsWith('data:')) {
        return { ...s, imageUrl: '', imageStatus: 'idle', imageError: '' }
      }
      return s
    }),
  }
}

function AppContent() {
  const { showToast } = useToast()
  const [page, setPage] = useState<'input' | 'storyboard'>('input')
  const [storyboard, setStoryboard] = useState<Storyboard | null>(null)
  const [lastParams, setLastParams] = useState<GenerateParams | null>(null)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return
      const parsed = normalizeStoryboard(JSON.parse(raw) as Partial<Storyboard>)
      if (parsed) {
        setStoryboard(parsed)
        setLastParams(paramsFromMeta(parsed.meta))
        setPage('storyboard')
      }
    } catch {
      // 本地数据损坏时忽略，回到输入页
    }
  }, [])

  const updateStoryboard = useCallback(
    (sb: Storyboard) => {
      setStoryboard(sb)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeForStorage(sb)))
      } catch {
        showToast('本地存储已满，旧数据可能丢失')
      }
    },
    [showToast]
  )

  const handleSuccess = useCallback(
    (data: Storyboard, params: GenerateParams) => {
      updateStoryboard(data)
      setLastParams(params)
      setPage('storyboard')
    },
    [updateStoryboard]
  )

  if (page === 'storyboard' && storyboard) {
    return (
      <StoryboardPage
        storyboard={storyboard}
        onStoryboardChange={updateStoryboard}
        onBack={() => setPage('input')}
        regenerateParams={lastParams || paramsFromMeta(storyboard.meta)}
        onRegenerated={updateStoryboard}
      />
    )
  }

  return <InputPage onSuccess={handleSuccess} />
}

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  )
}
